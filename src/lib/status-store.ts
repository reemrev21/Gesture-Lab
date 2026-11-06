import { create } from "zustand";

/** 자주 바뀌지 않는 앱 상태만 React 로 구독한다. (프레임 데이터는 frame.ts) */
export type LabStatus = "idle" | "camera" | "model" | "running" | "error";

interface StatusState {
  status: LabStatus;
  error: string | null;
  delegate: "GPU" | "CPU" | null;
  showDebug: boolean;
  showVideo: boolean;
  setStatus: (status: LabStatus) => void;
  setError: (message: string) => void;
  setDelegate: (delegate: "GPU" | "CPU" | null) => void;
  toggleDebug: () => void;
  setShowDebug: (show: boolean) => void;
  toggleVideo: () => void;
}

export const useStatus = create<StatusState>((set) => ({
  status: "idle",
  error: null,
  delegate: null,
  showDebug: true,
  showVideo: true,
  setStatus: (status) => set({ status, error: null }),
  setError: (error) => set({ status: "error", error }),
  setDelegate: (delegate) => set({ delegate }),
  toggleDebug: () => set((s) => ({ showDebug: !s.showDebug })),
  setShowDebug: (showDebug) => set({ showDebug }),
  toggleVideo: () => set((s) => ({ showVideo: !s.showVideo })),
}));
