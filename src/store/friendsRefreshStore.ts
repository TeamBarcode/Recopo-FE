import { create } from 'zustand';

interface FriendsRefreshState {
  version: number;
  refreshFriends: () => void;
}

// 알림창에서 친구 요청을 수락하면, 열려 있는 친구 화면의 목록도 다시 불러오게 알려줌
export const useFriendsRefreshStore = create<FriendsRefreshState>((set) => ({
  version: 0,
  refreshFriends: () => set((state) => ({ version: state.version + 1 })),
}));
