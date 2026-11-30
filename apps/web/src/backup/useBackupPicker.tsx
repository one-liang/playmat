import { useRef, type ChangeEvent } from 'react';
import { FILE_ACCEPT } from './format';

/** 選備份檔用的隱藏檔案欄位；pick() 打開檔案選擇器，選好後交給 onFile。 */
export function useBackupPicker(onFile: (file: File) => void, testId: string) {
  const ref = useRef<HTMLInputElement>(null);
  function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onFile(file);
  }
  return {
    pick: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="file"
        accept={FILE_ACCEPT}
        hidden
        onChange={onChange}
        data-testid={testId}
      />
    ),
  };
}
