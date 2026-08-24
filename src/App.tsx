import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArrowDown, ChevronRight, Crosshair, Disc3, Menu, Pause, Play, RotateCcw, Ruler, X } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter } from 'wouter';

const queryClient = new QueryClient();

const frames = Array.from({ length: 120 }, (_, index) =>
  `/frames/frame_${String(index * 2 + 1).padStart(4, '0')}.jpg`,
);
const playbackFps = 12;
const chapters = [
  { at: 0, label: 'The object', title: 'Time, held still.', body: 'A familiar silhouette. A different way of seeing it.' },
  { at: 0.22, label: 'The reveal', title: 'Turn the crown.', body: 'Follow the light around the case. Every angle is an answer.' },
  { at: 0.47, label: 'The mechanism', title: 'Precision is a moving thing.', body: 'Under the surface, hundreds of decisions keep a single hand honest.' },
  { at: 0.71, label: 'The detail', title: 'Nothing is incidental.', body: 'Edges catch light. Gaps become rhythm. The smallest parts carry the whole.' },
  { at: 0.9, label: 'The return', title: 'Back to the beginning.', body: 'One rotation, held in memory. Keep looking.' },
];

function scrollRatio(element: HTMLElement, progress: number) {
  const start = element.getBoundingClientRect().top + window.scrollY;
  const travel = Math.max(1, element.offsetHeight - window.innerHeight);
  return start + travel * Math.max(0, Math.min(1, progress));
}

function Home() {
  const sequenceRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageCache = useRef<Record<number, HTMLImageElement>>({});
  const frameIndex = useRef(0);
  const rafRef = useRef<number | null>(null);
  const playStarted = useRef(0);
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedFrameCount, setLoadedFrameCount] = useState(0);
  const [failedFrameCount, setFailedFrameCount] = useState(0);
  const [preloadAttempt, setPreloadAttempt] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const activeChapter = useMemo(() => {
    let current = chapters[0];
    chapters.forEach((chapter) => {
      if (progress >= chapter.at) current = chapter;
    });
    return current;
  }, [progress]);

  const drawImage = useCallback((index: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const image = imageCache.current[index];
    if (!image || !image.complete || !image.naturalWidth) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.scale(ratio, ratio);
    }
    context.fillStyle = '#12100e';
    context.fillRect(0, 0, width, height);
    const imageRatio = image.naturalWidth / image.naturalHeight;
    const canvasRatio = width / height;
    let drawWidth = width;
    let drawHeight = height;
    if (imageRatio > canvasRatio) drawHeight = width / imageRatio;
    else drawWidth = height * imageRatio;
    const x = (width - drawWidth) / 2;
    const y = (height - drawHeight) / 2;
    context.drawImage(image, x, y, drawWidth, drawHeight);
  }, []);

  const loadFrame = useCallback((index: number, display = true) => {
    const safeIndex = Math.max(0, Math.min(frames.length - 1, index));
    if (!imageCache.current[safeIndex] || !display) return;
    frameIndex.current = safeIndex;
    drawImage(safeIndex);
  }, [drawImage]);

  useEffect(() => {
    let cancelled = false;
    let nextFrameIndex = 0;
    const failedFrames: number[] = [];

    imageCache.current = {};
    frameIndex.current = 0;
    setLoadedFrameCount(0);
    setFailedFrameCount(0);
    setHasError(false);
    setIsLoading(true);
    window.scrollTo({ top: 0, behavior: 'auto' });

    const preloadFrame = (index: number) => new Promise<void>((resolve) => {
      const image = new Image();
      image.decoding = 'async';
      if (index === 0) image.fetchPriority = 'high';
      image.onload = () => {
        if (!cancelled) {
          imageCache.current[index] = image;
          setLoadedFrameCount((count) => count + 1);
        }
        resolve();
      };
      image.onerror = () => {
        if (!cancelled) failedFrames.push(index);
        resolve();
      };
      image.src = frames[index];
    });

    const worker = async () => {
      while (!cancelled) {
        const index = nextFrameIndex;
        nextFrameIndex += 1;
        if (index >= frames.length) return;
        await preloadFrame(index);
      }
    };

    const preloadSequence = async () => {
      await Promise.all(Array.from({ length: 8 }, worker));
      if (cancelled) return;
      if (failedFrames.length) {
        setFailedFrameCount(failedFrames.length);
        setHasError(true);
        setIsLoading(false);
        return;
      }
      setIsLoading(false);
      window.requestAnimationFrame(() => drawImage(0));
    };

    void preloadSequence();
    return () => {
      cancelled = true;
    };
  }, [drawImage, preloadAttempt]);

  useEffect(() => {
    if (!isLoading && !hasError) return;
    const htmlOverflow = document.documentElement.style.overflow;
    const bodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = htmlOverflow;
      document.body.style.overflow = bodyOverflow;
    };
  }, [hasError, isLoading]);

  const goToProgress = useCallback((nextProgress: number, smooth = true) => {
    const element = sequenceRef.current;
    if (!element) return;
    window.scrollTo({
      top: scrollRatio(element, nextProgress),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  useEffect(() => {
    if (isLoading || hasError) return;
    const element = sequenceRef.current;
    if (!element) return;
    const onScroll = () => {
      if (rafRef.current) return;
      rafRef.current = window.requestAnimationFrame(() => {
        const start = element.getBoundingClientRect().top + window.scrollY;
        const travel = Math.max(1, element.offsetHeight - window.innerHeight);
        const nextProgress = Math.max(0, Math.min(1, (window.scrollY - start) / travel));
        setProgress(nextProgress);
        loadFrame(Math.round(nextProgress * (frames.length - 1)));
        rafRef.current = null;
      });
    };
    const onResize = () => drawImage(frameIndex.current);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [drawImage, hasError, isLoading, loadFrame]);

  useEffect(() => {
    if (!isPlaying || isLoading || hasError) return;
    playStarted.current = performance.now() - progress * 9000;
    const tick = (time: number) => {
      const elapsed = (time - playStarted.current) / 9000;
      const nextProgress = elapsed >= 1 ? 0 : elapsed;
      goToProgress(nextProgress, false);
      if (elapsed >= 1) playStarted.current = time;
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [goToProgress, hasError, isLoading, isPlaying, progress]);

  useEffect(() => {
    if (isLoading || hasError) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        goToProgress(progress + 0.08);
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        goToProgress(progress - 0.08);
      }
      if (event.key === ' ') {
        event.preventDefault();
        setIsPlaying((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToProgress, hasError, isLoading, progress]);

  const restart = () => {
    setIsPlaying(false);
    goToProgress(0);
  };

  const copyOpacity = (chapter: typeof chapters[number]) => {
    const distance = Math.abs(progress - chapter.at);
    return Math.max(0, 1 - distance / 0.14);
  };

  const loadingProgress = Math.round((loadedFrameCount / frames.length) * 100);

  return (
    <div className="grain min-h-[100dvh] bg-[#12100e] text-[#eee9df]">
      <header className="fixed left-0 right-0 top-0 z-40 flex items-center justify-between px-5 py-5 mix-blend-difference md:px-10 md:py-7">
        <a href="#top" className="group flex items-center gap-3" data-testid="link-brand">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#eee9df]/70 text-[9px] font-medium tracking-[-0.12em]">KC</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">Kinetic Clock</span>
        </a>
        <nav className="hidden items-center gap-9 md:flex">
          <a href="#story" className="text-[10px] uppercase tracking-[0.16em] text-[#eee9df]/70 transition-colors hover:text-[#eee9df]" data-testid="link-story">The story</a>
          <a href="#specification" className="text-[10px] uppercase tracking-[0.16em] text-[#eee9df]/70 transition-colors hover:text-[#eee9df]" data-testid="link-specification">Specification</a>
          <a href="#colophon" className="text-[10px] uppercase tracking-[0.16em] text-[#eee9df]/70 transition-colors hover:text-[#eee9df]" data-testid="link-colophon">Colophon</a>
        </nav>
        <button type="button" onClick={() => setMenuOpen((value) => !value)} className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eee9df]/35 md:hidden" aria-label="Toggle menu" data-testid="button-toggle-menu">
          {menuOpen ? <X size={15} /> : <Menu size={15} />}
        </button>
      </header>
      {menuOpen && (
        <div className="fixed inset-x-0 top-0 z-30 bg-[#12100e]/95 px-6 pb-7 pt-24 backdrop-blur-md md:hidden">
          <div className="flex flex-col gap-5">
            <a href="#story" onClick={() => setMenuOpen(false)} className="font-display text-3xl italic" data-testid="menu-link-story">The story</a>
            <a href="#specification" onClick={() => setMenuOpen(false)} className="font-display text-3xl italic" data-testid="menu-link-specification">Specification</a>
            <a href="#colophon" onClick={() => setMenuOpen(false)} className="font-display text-3xl italic" data-testid="menu-link-colophon">Colophon</a>
          </div>
        </div>
      )}

      <main id="top">
        <section ref={sequenceRef} className="sequence-shell" aria-label="Kinetic Clock frame sequence">
          <div className="sequence-sticky">
            <canvas ref={canvasRef} className="sequence-canvas" aria-label={`A watch rotating through ${frames.length} frames at ${playbackFps} frames per second`} data-testid="canvas-watch-sequence" />
            <div className="sequence-vignette" />
            <div className="sequence-topwash" />
            <div className="relative z-10 flex h-full flex-col justify-between px-5 pb-7 pt-28 md:px-10 md:pb-10 md:pt-32">
              <div className="flex items-start justify-between">
                <div className="max-w-[320px] md:max-w-[370px]">
                  <p className="eyebrow reveal-up text-[#dcc18b]">A study in movement / 001</p>
                  <h1 className="reveal-up delay-1 mt-5 font-display text-[clamp(3.6rem,9vw,8.7rem)] leading-[.83] tracking-[-0.065em] text-[#f2eee5]">
                    Time<br /><em>in motion.</em>
                  </h1>
                </div>
                <div className="hidden pt-1 text-right md:block">
                  <p className="eyebrow text-[#eee9df]/55">Scroll to reveal</p>
                  <p className="mt-2 font-display text-xl italic text-[#eee9df]/80">{frames.length} frames / {playbackFps} fps</p>
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-end gap-4 md:grid-cols-[minmax(220px,380px)_1fr_auto] md:gap-10">
                <div className="relative min-h-[135px] md:min-h-[155px]">
                  {chapters.map((chapter, index) => (
                    <div
                      key={chapter.label}
                      className="absolute bottom-0 left-0 max-w-[360px] transition-[opacity,transform] duration-500"
                      style={{ opacity: copyOpacity(chapter), transform: `translateY(${(1 - copyOpacity(chapter)) * 14}px)` }}
                      aria-hidden={activeChapter.label !== chapter.label}
                    >
                      <p className="eyebrow mb-3 text-[#dcc18b]">{String(index + 1).padStart(2, '0')} / {chapter.label}</p>
                      <h2 className="font-display text-[clamp(1.8rem,4vw,3.4rem)] leading-[.95] tracking-[-0.04em]">{chapter.title}</h2>
                      <p className="mt-3 max-w-[290px] text-xs leading-relaxed text-[#eee9df]/60 md:text-sm">{chapter.body}</p>
                    </div>
                  ))}
                </div>
                <div className="hidden max-w-[265px] pb-1 text-sm leading-relaxed text-[#eee9df]/55 md:block">
                  The hands are only the visible part. Look closer and the object starts to tell on itself.
                </div>
                <div className="flex flex-col items-end gap-3 pb-1">
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={restart} className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eee9df]/35 text-[#eee9df]/75 transition-colors hover:border-[#dcc18b] hover:text-[#dcc18b]" aria-label="Restart sequence" data-testid="button-restart-sequence">
                      <RotateCcw size={14} />
                    </button>
                    <button type="button" onClick={() => setIsPlaying((value) => !value)} className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eee9df]/35 text-[#eee9df]/75 transition-colors hover:border-[#dcc18b] hover:text-[#dcc18b]" aria-label={isPlaying ? 'Pause sequence' : 'Play sequence'} data-testid="button-play-sequence">
                      {isPlaying ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
                    </button>
                  </div>
                  <p className="font-mono-custom text-[10px] tabular-nums text-[#eee9df]/55" data-testid="text-frame-counter">
                    FRAME {String(Math.round(progress * (frames.length - 1)) + 1).padStart(3, '0')} <span className="text-[#eee9df]/30">/ {String(frames.length).padStart(3, '0')}</span>
                  </p>
                </div>
              </div>
            </div>
            {isLoading && (
              <div className="preload-screen fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-[#12100e] px-6" data-testid="status-loading-sequence" role="status" aria-live="polite">
                <div className="preload-orbit" aria-hidden="true">
                  <span className="preload-hand preload-hand-long" />
                  <span className="preload-hand preload-hand-short" />
                  <span className="preload-pivot" />
                </div>
                <div className="relative z-10 w-full max-w-[560px]">
                  <div className="flex items-end justify-between gap-8 border-b border-[#eee9df]/15 pb-5">
                    <div>
                      <p className="eyebrow text-[#dcc18b]">Preparing the movement</p>
                      <p className="mt-3 font-display text-[clamp(2.4rem,7vw,5.5rem)] leading-[.86] tracking-[-0.055em]">Every frame,<br /><em>before time moves.</em></p>
                    </div>
                    <span className="font-mono-custom text-2xl tabular-nums text-[#eee9df] md:text-3xl">{String(loadingProgress).padStart(2, '0')}%</span>
                  </div>
                  <div className="mt-6 h-px overflow-hidden bg-[#eee9df]/15" role="progressbar" aria-label="Loading animation frames" aria-valuemin={0} aria-valuemax={frames.length} aria-valuenow={loadedFrameCount}>
                    <div className="h-full origin-left bg-[#dcc18b] transition-transform duration-300 ease-out" style={{ transform: `scaleX(${loadedFrameCount / frames.length})` }} />
                  </div>
                  <div className="mt-4 flex items-center justify-between font-mono-custom text-[9px] uppercase tracking-[0.16em] text-[#eee9df]/40">
                    <span>Loading image sequence</span>
                    <span>{String(loadedFrameCount).padStart(3, '0')} / {String(frames.length).padStart(3, '0')} frames</span>
                  </div>
                </div>
              </div>
            )}
            {hasError && (
              <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#12100e] px-6" data-testid="status-error-sequence" role="alert">
                <div className="max-w-md text-center">
                  <p className="eyebrow text-[#c97c65]">Sequence unavailable</p>
                  <p className="mt-5 font-display text-4xl leading-none">{failedFrameCount} {failedFrameCount === 1 ? 'frame needs' : 'frames need'} another moment.</p>
                  <p className="mt-5 text-sm leading-relaxed text-[#eee9df]/55">Check the connection and retry. Scrolling stays paused until the full movement is ready.</p>
                  <button type="button" onClick={() => setPreloadAttempt((attempt) => attempt + 1)} className="mt-8 border-b border-[#dcc18b] pb-1 text-sm text-[#dcc18b] transition-colors hover:border-[#eee9df] hover:text-[#eee9df]" data-testid="button-retry-sequence">Load all frames again</button>
                </div>
              </div>
            )}
            <div className="absolute bottom-7 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-3 text-[#eee9df]/50 md:flex">
              <ArrowDown size={14} className="animate-bounce" />
              <span className="eyebrow">Keep scrolling</span>
            </div>
          </div>
        </section>

        <div className="fixed bottom-5 right-5 z-30 flex items-center gap-3 md:bottom-8 md:right-10" data-testid="progress-controls">
          <span className="font-mono-custom text-[10px] tabular-nums text-[#eee9df]/55">{String(Math.round(progress * 100)).padStart(2, '0')}%</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={progress}
            onChange={(event) => goToProgress(Number(event.target.value), false)}
            className="h-px w-24 cursor-pointer accent-[#dcc18b] md:w-36"
            aria-label="Sequence progress"
            data-testid="input-sequence-progress"
          />
        </div>

        <section id="story" className="relative overflow-hidden bg-[#e3dacb] px-5 py-28 text-[#24201b] md:px-10 md:py-44">
          <div className="mx-auto grid max-w-[1280px] gap-20 md:grid-cols-[.8fr_1.35fr] md:gap-28">
            <div>
              <p className="eyebrow text-[#a25d45]">The story / 002</p>
              <div className="mt-14 flex items-start gap-4">
                <span className="mt-2 h-14 w-px bg-[#a25d45]" />
                <p className="font-display text-2xl leading-[1.1] tracking-[-0.03em] md:text-4xl">An instrument is a conversation between force and restraint.</p>
              </div>
            </div>
            <div>
              <p className="font-display text-[clamp(2.6rem,6vw,6rem)] leading-[.9] tracking-[-0.06em]">The watch does not measure time. <em>It performs it.</em></p>
              <p className="mt-12 max-w-[480px] text-sm leading-[1.8] text-[#24201b]/65 md:ml-auto md:mt-20">This sequence isolates a few seconds of a mechanical wristwatch turning under a single light source. Scroll slowly. Let the case move at the speed of your attention. This is a small lesson in how detail becomes feeling.</p>
              <button type="button" onClick={() => goToProgress(0.48)} className="group mt-10 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em]" data-testid="button-jump-mechanism">
                Revisit the mechanism <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#24201b]/35 transition-transform group-hover:translate-x-1"><ChevronRight size={14} /></span>
              </button>
            </div>
          </div>
          <div className="mx-auto mt-28 max-w-[1280px] border-t border-[#24201b]/20 pt-5 md:mt-48">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-[#24201b]/50">
              <span>Observation log</span><span>02 — 04</span>
            </div>
            <div className="mt-16 grid gap-12 md:grid-cols-3 md:gap-5">
              <div className="md:col-span-2">
                <p className="font-display text-[clamp(2.2rem,5vw,5.4rem)] leading-[.9] tracking-[-0.06em]">Light is the first complication.</p>
              </div>
              <p className="max-w-[240px] text-xs leading-[1.8] text-[#24201b]/60 md:pt-2">Watch the gold catch the edge of the dark. The image changes before the object does.</p>
            </div>
          </div>
        </section>

        <section id="specification" className="bg-[#12100e] px-5 py-28 md:px-10 md:py-40">
          <div className="mx-auto max-w-[1280px]">
            <div className="flex items-end justify-between border-b border-[#eee9df]/15 pb-6">
              <div>
                <p className="eyebrow text-[#dcc18b]">Anatomy / 003</p>
                <h2 className="mt-6 font-display text-[clamp(3rem,7vw,7rem)] leading-[.82] tracking-[-0.065em]">Small parts.<br /><em>Long memory.</em></h2>
              </div>
              <p className="hidden pb-1 font-mono-custom text-[10px] text-[#eee9df]/45 md:block">THE COMPONENTS THAT MAKE A MOMENT</p>
            </div>
            <div className="mt-16 grid gap-5 md:grid-cols-[1.1fr_.9fr_.9fr]">
              <article className="group relative min-h-[340px] overflow-hidden border border-[#eee9df]/15 bg-[#1b1814] p-6 md:min-h-[485px] md:p-8">
                <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full border border-[#dcc18b]/20 transition-transform duration-700 group-hover:scale-110" />
                <div className="absolute -right-5 -top-5 h-56 w-56 rounded-full border border-[#dcc18b]/30" />
                <Crosshair className="text-[#dcc18b]" size={18} strokeWidth={1} />
                <div className="absolute bottom-7 left-7 right-7">
                  <p className="eyebrow text-[#eee9df]/45">01 / The dial</p>
                  <h3 className="mt-3 font-display text-3xl italic">A quiet face.</h3>
                  <p className="mt-4 max-w-[290px] text-xs leading-[1.75] text-[#eee9df]/55">Legibility is not decoration. It is the discipline of leaving enough alone.</p>
                </div>
              </article>
              <article className="group border border-[#eee9df]/15 bg-[#1b1814] p-6 md:p-8">
                <Ruler className="text-[#c97c65]" size={18} strokeWidth={1} />
                <div className="mt-28 md:mt-48">
                  <p className="eyebrow text-[#eee9df]/45">02 / The case</p>
                  <h3 className="mt-3 font-display text-3xl italic">Edges with purpose.</h3>
                  <p className="mt-4 text-xs leading-[1.75] text-[#eee9df]/55">Brushed steel holds the light; polished steel sends it back.</p>
                </div>
              </article>
              <article className="group border border-[#eee9df]/15 bg-[#1b1814] p-6 md:p-8">
                <Disc3 className="text-[#dcc18b]" size={18} strokeWidth={1} />
                <div className="mt-28 md:mt-48">
                  <p className="eyebrow text-[#eee9df]/45">03 / The movement</p>
                  <h3 className="mt-3 font-display text-3xl italic">A measured pulse.</h3>
                  <p className="mt-4 text-xs leading-[1.75] text-[#eee9df]/55">A sequence of tiny agreements, keeping one promise.</p>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="bg-[#c97c65] px-5 py-28 text-[#241914] md:px-10 md:py-44">
          <div className="mx-auto max-w-[1280px]">
            <div className="grid gap-16 md:grid-cols-[1.2fr_.8fr] md:items-end">
              <div>
                <p className="eyebrow text-[#241914]/55">A note on making / 004</p>
                <p className="mt-12 max-w-[750px] font-display text-[clamp(3rem,7vw,7.6rem)] leading-[.84] tracking-[-0.07em]">Good design gives the eye somewhere to <em>wait.</em></p>
              </div>
              <div className="md:pb-2">
                <p className="max-w-[310px] text-sm leading-[1.8] text-[#241914]/70">Kinetic Clock is a learning experience built around a simple gesture: scroll. Nothing is added between you and the object except time.</p>
                <button type="button" onClick={restart} className="group mt-9 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em]" data-testid="button-restart-footer">
                  Start the study again <RotateCcw size={14} className="transition-transform duration-500 group-hover:-rotate-90" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <footer id="colophon" className="bg-[#12100e] px-5 pb-8 pt-24 md:px-10 md:pb-10 md:pt-36">
          <div className="mx-auto max-w-[1280px]">
            <div className="flex flex-col justify-between gap-16 md:flex-row">
              <div>
                <p className="eyebrow text-[#dcc18b]">Kinetic Clock</p>
                <p className="mt-7 max-w-[520px] font-display text-[clamp(2.5rem,5vw,5rem)] leading-[.88] tracking-[-0.06em]">Stay with<br /><em>the moment.</em></p>
              </div>
              <div className="grid grid-cols-2 gap-x-14 gap-y-3 self-end text-[10px] uppercase tracking-[0.15em] text-[#eee9df]/55">
                <a href="#top" className="transition-colors hover:text-[#dcc18b]" data-testid="link-back-top">Back to top</a>
                <button type="button" onClick={() => setIsPlaying((value) => !value)} className="text-left transition-colors hover:text-[#dcc18b]" data-testid="button-footer-play">{isPlaying ? 'Pause study' : 'Play study'}</button>
                <span>{frames.length} frames / {playbackFps} fps</span>
                <span>One object</span>
              </div>
            </div>
            <div className="mt-24 flex flex-col justify-between gap-4 border-t border-[#eee9df]/15 pt-5 text-[9px] uppercase tracking-[0.14em] text-[#eee9df]/35 md:flex-row">
              <span>Interactive image sequence / 2024</span>
              <span>Designed for attentive scrolling</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <ErrorBoundary>
            <Router />
          </ErrorBoundary>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
