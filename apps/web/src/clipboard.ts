import { taskRef } from './api';
import { tr, trf } from './i18n';
import { showToast } from './toast';

/** 글을 클립보드에 복사한다. http 주소처럼 클립보드 API가 막힌 곳은 임시 입력칸으로 대신한다. */
export async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(box);
    box.select();
    document.execCommand('copy');
    box.remove();
  }
  showToast(message);
}

/** 태스크 ID(POT-123, 접두어가 없는 Space는 예전 6자리 코드)를 복사한다. */
export const copyTaskId = (task: { key: string | null; code: string }) => copyText(taskRef(task), trf('idCopied', taskRef(task)));

export const copyIdLabel = () => tr('copyId');
