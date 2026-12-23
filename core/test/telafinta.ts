/** Una tela che non disegna ma misura le parole. */
export const tela = (width = 1280, height = 800) => {
  const c = new Proxy({ measureText: (t: string) => ({ width: t.length * 7 }), isPointInPath: () => true, getImageData: () => ({ data: new Uint8ClampedArray(4e6) }) } as Record<string, unknown>, {
    get: (q, k: string) => (k in q ? q[k] : () => undefined),
    set: () => true,
  });
  return { width: 0, height: 0, getContext: (che: string) => (che === '2d' ? c : null), getBoundingClientRect: () => ({ width, height }) } as unknown as HTMLCanvasElement;
};
