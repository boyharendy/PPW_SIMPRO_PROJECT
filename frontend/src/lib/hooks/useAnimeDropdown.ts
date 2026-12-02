'use client';

import { useState, useRef, useEffect } from 'react';
import { animate, remove, stagger } from 'animejs';

export interface UseAnimeDropdownOptions {
  open: boolean;
  onClose?: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
  animateItems?: boolean;
  itemSelector?: string;
  duration?: number;
  exitDuration?: number;
  closeOnEsc?: boolean;
  closeOnClickOutside?: boolean;
  ease?: string;
  exitEase?: string;
}

export function useAnimeDropdown({
  open,
  onClose,
  triggerRef,
  animateItems = true,
  itemSelector = '.anime-dropdown-item',
  duration = 200,
  exitDuration = 130,
  closeOnEsc = true,
  closeOnClickOutside = true,
  ease = 'outCubic',
  exitEase = 'outQuad',
}: UseAnimeDropdownOptions) {
  const [prevOpen, setPrevOpen] = useState<boolean>(open);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setIsExiting(false);
    } else {
      setIsExiting(true);
    }
  }

  const mounted = open || isExiting;

  useEffect(() => {
    if (!isExiting || open) return;

    const el = menuRef.current;
    if (!el) {
      const immediate = setTimeout(() => setIsExiting(false), 0);
      return () => clearTimeout(immediate);
    }

    remove(el);
    animate(el, {
      opacity: [1, 0],
      scale: [1, 0.97],
      translateY: [0, -4],
      duration: exitDuration,
      ease: exitEase,
      onComplete: () => {
        setIsExiting(false);
      },
    });

    const safetyTimer = setTimeout(() => {
      setIsExiting(false);
    }, exitDuration + 50);

    return () => clearTimeout(safetyTimer);
  }, [isExiting, open, exitDuration, exitEase]);

  useEffect(() => {
    if (!open || isExiting || !menuRef.current) return;

    const el = menuRef.current;
    remove(el);

    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px) scale(0.97)';

    animate(el, {
      opacity: [0, 1],
      scale: [0.97, 1],
      translateY: [-6, 0],
      duration,
      ease,
    });

    if (animateItems) {
      const items = el.querySelectorAll(itemSelector);
      if (items.length > 0) {
        remove(items);
        items.forEach((item) => {
          (item as HTMLElement).style.opacity = '0';
          (item as HTMLElement).style.transform = 'translateY(-3px)';
        });

        animate(items, {
          opacity: [0, 1],
          translateY: [-3, 0],
          delay: stagger(14, { start: 20 }),
          duration: 180,
          ease: 'outCubic',
        });
      }
    }
  }, [open, isExiting, animateItems, itemSelector, duration, ease]);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (!closeOnClickOutside) return;
      const target = e.target as Node;

      if (triggerRef?.current && triggerRef.current.contains(target)) {
        return;
      }

      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose?.();
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (closeOnEsc && e.key === 'Escape') {
        onClose?.();
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, triggerRef, closeOnClickOutside, closeOnEsc]);

  return {
    mounted,
    menuRef,
    isExiting,
  };
}
