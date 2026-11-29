import { encodeImageFrame, type UploadError } from '@playmat/table-core';
import type { ImageEvent, RoomConnection, RoomSnapshot } from './connection';

/** 上傳停下來的原因：伺服器拒絕的原因，或 missing（收藏裡找不到這張卡圖）。 */
export type UploadProblem = Exclude<UploadError, 'not-needed'> | 'missing';

/** 同時在路上的卡圖張數。一次送太多張，進度條就看不出在動。 */
const IN_FLIGHT = 2;

/**
 * 按下「準備好了」之後，把牌組用到、房間還缺的卡圖一張一張傳上去（見 docs/adr/0004）。
 * 要傳哪些看伺服器送來的 upload.missing；一張存好了，伺服器送來的新清單就少掉那張。
 * 斷線時停下，重新連上後照新的清單接著傳，已經存好的不會重傳。
 */
export class ImageUploader {
  private readonly inFlight = new Set<string>();
  private problem: UploadProblem | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly connection: Pick<
      RoomConnection,
      'getSnapshot' | 'subscribe' | 'onImageEvent' | 'sendImage'
    >,
    /** 從自己的收藏讀出卡圖檔案。 */
    private readonly readImage: (id: string) => Promise<Blob | null>,
  ) {}

  start(): () => void {
    const offSnapshot = this.connection.subscribe(() => this.changed());
    const offImage = this.connection.onImageEvent((event) => this.handle(event));
    this.changed();
    return () => {
      offSnapshot();
      offImage();
      this.inFlight.clear();
    };
  }

  getProblem = (): UploadProblem | null => this.problem;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** 出問題之後再試一次。 */
  retry(): void {
    this.inFlight.clear();
    this.setProblem(null);
    this.pump();
  }

  private setProblem(problem: UploadProblem | null) {
    if (this.problem === problem) return;
    this.problem = problem;
    for (const listener of this.listeners) listener();
  }

  /** 現在該傳的卡圖：在選牌組的階段、自己按了準備好了、房間還缺的那些。 */
  private wanted(snapshot: RoomSnapshot): string[] {
    const room = snapshot.room;
    if (snapshot.status !== 'open' || !room || room.phase !== 'lobby') return [];
    if (!room.players[room.you]?.ready) return [];
    return room.upload?.missing ?? [];
  }

  private changed() {
    const snapshot = this.connection.getSnapshot();
    if (snapshot.status !== 'open') {
      this.inFlight.clear();
      return;
    }
    const wanted = this.wanted(snapshot);
    const missing = new Set(wanted);
    for (const id of this.inFlight) if (!missing.has(id)) this.inFlight.delete(id);
    // 取消準備、換了牌組或都傳完了：之前的問題不算了，下次按準備好了重新開始
    if (wanted.length === 0) this.setProblem(null);
    this.pump();
  }

  private pump() {
    if (this.problem) return;
    for (const id of this.wanted(this.connection.getSnapshot())) {
      if (this.inFlight.size >= IN_FLIGHT) break;
      if (this.inFlight.has(id)) continue;
      this.inFlight.add(id);
      void this.send(id);
    }
  }

  private async send(id: string) {
    let frame: Uint8Array<ArrayBuffer> | null;
    try {
      const blob = await this.readImage(id);
      if (!blob) return this.fail(id, 'missing');
      frame = encodeImageFrame(id, blob.type, await blob.arrayBuffer());
    } catch {
      return this.fail(id, 'missing');
    }
    // 讀檔的時候斷線了，或按了重試：重新連上後會照新的清單再送
    if (!this.inFlight.has(id)) return;
    if (!frame) return this.fail(id, 'bad-image');
    if (!this.connection.sendImage(frame)) this.inFlight.delete(id);
  }

  private fail(id: string, problem: UploadProblem) {
    this.inFlight.delete(id);
    this.setProblem(problem);
  }

  private handle(event: ImageEvent) {
    if (event.type !== 'uploadFailed') return;
    if (event.id) this.inFlight.delete(event.id);
    // 上傳途中換了牌組：新的清單會告訴我們該傳什麼
    if (event.error === 'not-needed') this.pump();
    else this.setProblem(event.error);
  }
}
