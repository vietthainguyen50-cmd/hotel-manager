import { useEffect } from 'react';

/**
 * Cap nhat tieu de trang SPA khi dieu huong giua cac tuyen duong.
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
