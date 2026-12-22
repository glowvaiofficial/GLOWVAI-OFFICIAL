import { create } from "zustand";

/** The size picked in the product page's buy box, per product, so the phone bar adds the same size. */
interface SelectedSizeState {
  sizes: Record<string, string>;
  setSize: (productId: string, size: string) => void;
}

export const useSelectedSize = create<SelectedSizeState>((set) => ({
  sizes: {},
  setSize: (productId, size) => set((s) => ({ sizes: { ...s.sizes, [productId]: size } })),
}));
