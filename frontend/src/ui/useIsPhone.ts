import { useEffect, useState } from 'react';

// A phone is a touch-class device or a very narrow viewport — same test the store uses to pick the
// default view, kept reactive here so an orientation change / resize re-evaluates. Desktop always
// resolves to false, so the desktop experience is never affected.
function detect(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 640;
  const mobileUA = /Mobi|Android|iPhone|iPod/i.test(navigator.userAgent);
  return mobileUA || narrow;
}

export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(detect);
  useEffect(() => {
    const on = () => setPhone(detect());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return phone;
}
