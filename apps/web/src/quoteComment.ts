const EVENT = 'taskup:quote-comment';

/** 설명에서 고른 글을 댓글 입력칸에 인용해 달라고 알린다. */
export const quoteToComment = (text: string) => window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: text }));

export const onQuoteComment = (handler: (text: string) => void) => {
  const listener = (e: Event) => handler((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};
