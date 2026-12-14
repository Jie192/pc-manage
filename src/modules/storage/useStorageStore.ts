import { create } from 'zustand';

export type StorageTab = 'disk' | 'clean' | 'dedup';
export type StorageSubView = 'hub' | 'disk' | 'clean' | 'smart-clean' | 'deep-clean' | 'dedup';

interface StorageStoreState {
  activeTab: StorageTab;
  deepCleanExpanded: boolean;
  openSubView: (view: StorageSubView) => void;
  setActiveTab: (tab: StorageTab) => void;
  setDeepCleanExpanded: (expanded: boolean) => void;
  backToHub: () => void;
}

export const useStorageStore = create<StorageStoreState>((set) => ({
  activeTab: 'disk',
  deepCleanExpanded: false,
  openSubView: (view) => {
    if (view === 'deep-clean') {
      set({ activeTab: 'clean', deepCleanExpanded: true });
    } else if (view === 'smart-clean' || view === 'clean') {
      set({ activeTab: 'clean' });
    } else if (view === 'dedup') {
      set({ activeTab: 'dedup' });
    } else {
      set({ activeTab: 'disk' });
    }
  },
  setActiveTab: (activeTab) => set({ activeTab }),
  setDeepCleanExpanded: (deepCleanExpanded) => set({ deepCleanExpanded }),
  backToHub: () => set({ activeTab: 'disk' }),
}));
