'use client';

import * as React from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

const CARD_RESTING_ROTATE_ENTRY = [-3, -1.5, 0, 1.5, 3] as const;
const CARD_PARALLAX_DEPTH = [0.35, 0.65, 1.0, 0.65, 0.35] as const;

/**
 * Coordinates GPU-composited GSAP SplitText headline reveals, staggered hero
 * choreography, ambient cloud drift, restrained pointer parallax, ScrollTrigger
 * section transitions, and Lenis smooth scrolling while respecting reduced motion.
 */
export function LandingMotionOrchestrator({
  children,
}: {
  children: React.ReactNode;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const container = rootRef.current;
      if (!container) return;

      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const lenis = new Lenis({
          duration: 1.12,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
        });

        const onLenisScroll = () => {
          ScrollTrigger.update();
        };
        lenis.on('scroll', onLenisScroll);

        const onTick = (time: number) => {
          lenis.raf(time * 1000);
        };
        gsap.ticker.add(onTick);
        gsap.ticker.lagSmoothing(0);

        const onAnchorClick = (event: MouseEvent) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest('a[href^="#"]') as HTMLAnchorElement | null;
          if (!anchor) return;
          const hash = anchor.getAttribute('href');
          if (!hash || hash === '#') return;
          const el = document.querySelector<HTMLElement>(hash);
          if (!el) return;
          event.preventDefault();
          lenis.scrollTo(el, { offset: -76 });
        };
        container.addEventListener('click', onAnchorClick);

        let heroSplit: SplitText | null = null;
        const sectionSplits: SplitText[] = [];
        let removePointerListeners: (() => void) | null = null;

        const root = rootRef.current;
        if (root) {
          const navEl = root.querySelector<HTMLElement>('[data-hero-nav]');
          const trustEl = root.querySelector<HTMLElement>('[data-hero-trust]');
          const headlineEl = root.querySelector<HTMLElement>('[data-hero-headline]');
          const subtitleEl = root.querySelector<HTMLElement>('[data-hero-subtitle]');
          const searchEl = root.querySelector<HTMLElement>('[data-hero-search]');
          const heroStageEl = root.querySelector<HTMLElement>('[data-hero-stage]');
          const heroCopyEl = root.querySelector<HTMLElement>('[data-hero-copy]');
          const heroFanEl = root.querySelector<HTMLElement>('[data-hero-fan]');

          const cardEnterEls = gsap.utils.toArray<HTMLElement>(
            '[data-hero-card-enter]',
            root,
          );
          const cardFloatEls = gsap.utils.toArray<HTMLElement>(
            '[data-hero-card-float]',
            root,
          );
          const cardParallaxEls = gsap.utils.toArray<HTMLElement>(
            '[data-hero-card-parallax]',
            root,
          );

          // 1. Initial page-load choreography (runs immediately without FOUC delay)
          const introTl = gsap.timeline({
            defaults: { ease: 'expo.out' },
          });

          if (navEl) {
            introTl.from(
              navEl,
              {
                y: -14,
                opacity: 0,
                duration: 0.55,
                ease: 'power4.out',
                clearProps: 'transform,opacity',
              },
              0,
            );
          }

          if (trustEl) {
            introTl.from(
              trustEl,
              {
                y: 12,
                opacity: 0,
                duration: 0.5,
                ease: 'power4.out',
                clearProps: 'transform,opacity',
              },
              0.06,
            );
          }

          if (headlineEl) {
            heroSplit = SplitText.create(headlineEl, {
              type: 'lines,words',
              mask: 'lines',
              autoSplit: false,
              aria: 'auto',
            });
            heroSplit.masks.forEach((maskEl) => {
              const el = maskEl as HTMLElement;
              el.style.paddingBottom = '0.08em';
              el.style.marginBottom = '-0.08em';
            });
            const splitRef = heroSplit;
            introTl.from(
              heroSplit.words,
              {
                yPercent: 110,
                duration: 0.88,
                stagger: 0.04,
                ease: 'expo.out',
                clearProps: 'transform',
                onComplete: () => {
                  splitRef.revert();
                },
              },
              0.12,
            );
          }

          if (subtitleEl) {
            introTl.from(
              subtitleEl,
              {
                y: 14,
                opacity: 0,
                duration: 0.58,
                ease: 'power4.out',
                clearProps: 'transform,opacity',
              },
              0.3,
            );
          }

          if (searchEl) {
            introTl.from(
              searchEl,
              {
                y: 18,
                scale: 0.97,
                opacity: 0,
                duration: 0.68,
                ease: 'expo.out',
                clearProps: 'transform,opacity',
              },
              0.38,
            );
          }

          if (cardEnterEls.length > 0) {
            introTl.from(
              cardEnterEls,
              {
                y: 44,
                opacity: 0,
                scale: 0.94,
                rotate: (index: number) =>
                  CARD_RESTING_ROTATE_ENTRY[index] ?? 0,
                duration: 0.85,
                stagger: { each: 0.09, from: 'center' },
                ease: 'expo.out',
                clearProps: 'transform,opacity',
              },
              0.32,
            );
          }

          // 2. Subtle idle technician card breathing
          cardFloatEls.forEach((el, index) => {
            const amplitude = index === 2 ? -4 : -5;
            gsap.to(el, {
              y: amplitude,
              duration: 3.4 + index * 0.35,
              delay: 1.25 + index * 0.14,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
          });

          // 3. Pointer parallax across 5-card collage (fine pointers only)
          if (
            heroStageEl &&
            cardParallaxEls.length > 0 &&
            window.matchMedia('(hover: hover) and (pointer: fine)').matches
          ) {
            const xSetters = cardParallaxEls.map((el) =>
              gsap.quickTo(el, 'x', { duration: 0.65, ease: 'power3.out' }),
            );
            const ySetters = cardParallaxEls.map((el) =>
              gsap.quickTo(el, 'y', { duration: 0.65, ease: 'power3.out' }),
            );

            const handleMove = (event: PointerEvent) => {
              const rect = heroStageEl.getBoundingClientRect();
              if (!rect.width || !rect.height) return;
              const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
              const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
              cardParallaxEls.forEach((_, idx) => {
                const factor = CARD_PARALLAX_DEPTH[idx] ?? 0.5;
                xSetters[idx]?.(nx * 7 * factor);
                ySetters[idx]?.(ny * 4 * factor);
              });
            };

            const handleLeave = () => {
              cardParallaxEls.forEach((_, idx) => {
                xSetters[idx]?.(0);
                ySetters[idx]?.(0);
              });
            };

            heroStageEl.addEventListener('pointermove', handleMove, {
              passive: true,
            });
            heroStageEl.addEventListener('pointerleave', handleLeave);

            removePointerListeners = () => {
              heroStageEl.removeEventListener('pointermove', handleMove);
              heroStageEl.removeEventListener('pointerleave', handleLeave);
            };
          }

          // 4. Slow ambient cloud layers at differentiated speeds
          const cloudBack = root.querySelector<HTMLElement>('[data-hero-cloud-back]');
          const cloudLeft = root.querySelector<HTMLElement>('[data-hero-cloud-left]');
          const cloudRight = root.querySelector<HTMLElement>('[data-hero-cloud-right]');

          if (cloudBack) {
            gsap.to(cloudBack, {
              xPercent: 2.2,
              duration: 36,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
          }
          if (cloudLeft) {
            gsap.to(cloudLeft, {
              x: 16,
              duration: 28,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
          }
          if (cloudRight) {
            gsap.to(cloudRight, {
              x: -16,
              duration: 31,
              repeat: -1,
              yoyo: true,
              ease: 'sine.inOut',
            });
          }

          // 5. Restrained ScrollTrigger scrub on hero exit
          if (heroStageEl) {
            if (cloudBack) {
              gsap.to(cloudBack, {
                yPercent: -9,
                ease: 'none',
                scrollTrigger: {
                  trigger: heroStageEl,
                  start: 'top top',
                  end: 'bottom top',
                  scrub: true,
                },
              });
            }
            if (cloudLeft || cloudRight) {
              gsap.to([cloudLeft, cloudRight].filter(Boolean), {
                yPercent: -14,
                ease: 'none',
                scrollTrigger: {
                  trigger: heroStageEl,
                  start: 'top top',
                  end: 'bottom top',
                  scrub: true,
                },
              });
            }
            if (heroCopyEl) {
              gsap.to(heroCopyEl, {
                y: -26,
                opacity: 0.88,
                ease: 'none',
                scrollTrigger: {
                  trigger: heroStageEl,
                  start: 'top top',
                  end: 'bottom top',
                  scrub: true,
                },
              });
            }
            if (heroFanEl) {
              gsap.to(heroFanEl, {
                y: 18,
                scale: 0.985,
                ease: 'none',
                scrollTrigger: {
                  trigger: heroStageEl,
                  start: 'top top',
                  end: 'bottom top',
                  scrub: true,
                },
              });
            }
          }

          // 6. Below-the-fold masked heading + staggered group reveals
          const revealHeadings = gsap.utils.toArray<HTMLElement>(
            '[data-reveal-heading]',
            root,
          );
          revealHeadings.forEach((heading) => {
            const split = SplitText.create(heading, {
              type: 'lines,words',
              mask: 'lines',
              autoSplit: false,
              aria: 'auto',
            });
            split.masks.forEach((maskEl) => {
              const el = maskEl as HTMLElement;
              el.style.paddingBottom = '0.08em';
              el.style.marginBottom = '-0.08em';
            });
            sectionSplits.push(split);
            gsap.from(split.words, {
              yPercent: 110,
              duration: 0.72,
              stagger: 0.035,
              ease: 'expo.out',
              clearProps: 'transform',
              onComplete: () => {
                split.revert();
              },
              scrollTrigger: {
                trigger: heading,
                start: 'top 88%',
                once: true,
              },
            });
          });

          const revealGroups = gsap.utils.toArray<HTMLElement>(
            '[data-reveal-group]',
            root,
          );
          revealGroups.forEach((group) => {
            const items = gsap.utils.toArray<HTMLElement>(
              '[data-reveal-item]',
              group,
            );
            if (items.length === 0) return;
            gsap.from(items, {
              y: 22,
              opacity: 0,
              duration: 0.65,
              stagger: 0.08,
              ease: 'power4.out',
              clearProps: 'transform,opacity',
              scrollTrigger: {
                trigger: group,
                start: 'top 86%',
                once: true,
              },
            });
          });

          if (document.fonts && document.fonts.status !== 'loaded') {
            void document.fonts.ready.then(() => {
              ScrollTrigger.refresh();
            });
          } else {
            ScrollTrigger.refresh();
          }
        }

        return () => {
          removePointerListeners?.();
          container.removeEventListener('click', onAnchorClick);
          gsap.ticker.remove(onTick);
          lenis.off('scroll', onLenisScroll);
          lenis.destroy();
          heroSplit?.revert();
          sectionSplits.forEach((split) => split.revert());
        };
      });

      return () => {
        mm.revert();
      };
    },
    { scope: rootRef },
  );

  return <div ref={rootRef}>{children}</div>;
}
