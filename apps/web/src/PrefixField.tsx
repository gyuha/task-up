import { useSpaces } from './api';
import { tr, trf } from './i18n';

export const PREFIX_PATTERN = /^[A-Z]{2,6}$/;

/** 영문 대문자만 남기고 최대 6자로 줄인다. 소문자는 대문자로 바꿔 받는다. */
export const cleanPrefix = (value: string) => value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);

/** 이름의 영문 단어 첫 글자로 접두어를 제안한다(예: "Point of Tea" → POT). 영문이 없으면 빈 값이다. */
export function suggestPrefix(name: string) {
  const words = name.match(/[A-Za-z]+/g) ?? [];
  const initials = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  return cleanPrefix(initials);
}

/** 내가 볼 수 있는 Space 중에 이미 이 접두어를 쓰는 곳이 있는가. 볼 수 없는 Space의 접두어는 서버가 저장할 때 막는다. */
export function usePrefixTaken(prefix: string) {
  const spaces = useSpaces().data;
  return prefix !== '' && (spaces?.some((s) => s.prefix === prefix) ?? false);
}

/** 접두어 입력칸. 입력은 대문자로 바뀌고, 다음에 만들 태스크 ID가 어떻게 보일지 미리 보여 준다. */
export function PrefixField({ value, onChange, autoFocus }: { value: string; onChange: (prefix: string) => void; autoFocus?: boolean }) {
  const taken = usePrefixTaken(value);
  return (
    <div className="prefix-field">
      <input
        className="input" aria-label={tr('prefix')} aria-invalid={taken} placeholder="POT" maxLength={6} autoFocus={autoFocus} spellCheck={false} autoComplete="off"
        value={value} onChange={(e) => onChange(cleanPrefix(e.target.value))}
      />
      {taken
        ? <span className="form-error" role="alert">{tr('prefixTaken')}</span>
        : PREFIX_PATTERN.test(value) && <span className="prefix-preview">{trf('prefixPreview', `${value}-1`)}</span>}
    </div>
  );
}
