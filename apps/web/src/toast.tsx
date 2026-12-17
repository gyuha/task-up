import { useEffect, useState } from 'react';

let listener: (message: string) => void = () => {};
export const showToast = (message: string) => listener(message);

export function Toast() {
  const [message, setMessage] = useState('');
  useEffect(() => { listener = setMessage; }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  return message ? <div className="toast" role="alert">{message}</div> : null;
}
