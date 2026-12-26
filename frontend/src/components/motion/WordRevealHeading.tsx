'use client';

import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import {
  getViewportAnimationProfile,
  splitHeadingWords,
} from '@/lib/animation-scope';
import { useAnimationScope } from '@/components/motion/AnimationScopeContext';

export interface WordRevealHeadingProps {
  as?: 'h1' | 'h2' | 'h3' | 'h4';
  text: string;
  className?: string;
}

export function WordRevealHeading({
  as = 'h1',
  text,
  className = '',
}: WordRevealHeadingProps) {
  const scope = useAnimationScope();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const words = splitHeadingWords(text);

  useEffect(() => {
    const el = headingRef.current;
    if (!scope.enabled || !el) return;

    const { heading } = getViewportAnimationProfile({
      isDesktop: scope.isDesktop,
      canHover: scope.canHover,
      reducedMotion: scope.reducedMotion,
    });
    if (!heading.enabled || typeof IntersectionObserver === 'undefined') return;

    // Sengaja bukan ScrollTrigger: refresh-nya (tiap tinggi halaman berubah) mengulang
    // animasi dari awal sehingga judul bisa tertahan tidak terlihat setelah data disimpan.
    const ctx = gsap.context(() => {
      const reveal = gsap.fromTo(
        el.querySelectorAll('[data-word-reveal]'),
        { yPercent: 105, y: heading.yOffset, opacity: 0 },
        {
          yPercent: 0,
          y: 0,
          opacity: 1,
          duration: heading.duration,
          stagger: heading.stagger,
          ease: heading.ease,
          clearProps: 'transform,opacity',
          paused: true,
        }
      );
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        reveal.play();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, el);

    return () => ctx.revert();
  }, [text, scope.enabled, scope.isDesktop, scope.canHover, scope.reducedMotion]);

  const Tag = as;

  if (!scope.enabled || words.length === 0) {
    return <Tag className={className}>{text}</Tag>;
  }

  return (
    <Tag ref={headingRef} className={className} aria-label={text}>
      {words.map((word, idx) => (
        <React.Fragment key={`${word}-${idx}`}>
          <span className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em]">
            <span data-word-reveal className="inline-block" aria-hidden="true">
              {word}
            </span>
          </span>
          {idx < words.length - 1 ? ' ' : null}
        </React.Fragment>
      ))}
    </Tag>
  );
}

export default WordRevealHeading;
