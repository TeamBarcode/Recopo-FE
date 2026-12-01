import { apiClient } from './client';
import type { Idea } from './idea';

// 백엔드 실제 코드(FriendController/DTO) 기준 — 명세서와 필드 이름, 응답 본문 유무가 다름

// ===== 친구 신청 (201, 본문 없음) =====
export interface FriendRequestBody {
  receiverId: number;
}

export const postFriendRequest = async (request: FriendRequestBody): Promise<void> => {
  await apiClient.post('/api/friends/requests', request);
};

// ===== 친구 목록 조회 =====
export interface Friend {
  memberId: number;
  nickname: string;
  profileImageUrl: string | null;
}

export const getFriends = async (): Promise<Friend[]> => {
  const { data } = await apiClient.get<Friend[]>('/api/friends');
  return data;
};

// ===== 친구 삭제 (204) =====
export const deleteFriend = async (friendId: number): Promise<void> => {
  await apiClient.delete(`/api/friends/${friendId}`);
};

// ===== 보낸 친구 요청 목록 =====
export interface SentFriendRequest {
  requestId: number;
  receiverId: number;
  receiverNickname: string;
  receiverProfileImageUrl: string | null;
  createdAt: string;
}

export const getSentFriendRequests = async (): Promise<SentFriendRequest[]> => {
  const { data } = await apiClient.get<SentFriendRequest[]>('/api/friends/requests/sent');
  return data;
};

// ===== 보낸 친구 요청 취소 (204) =====
export const deleteFriendRequest = async (requestId: number): Promise<void> => {
  await apiClient.delete(`/api/friends/requests/${requestId}`);
};

// ===== 받은 친구 요청 목록 =====
export interface ReceivedFriendRequest {
  requestId: number;
  requesterId: number;
  nickname: string;
  profileImageUrl: string | null;
  createdAt: string;
}

export const getReceivedFriendRequests = async (): Promise<ReceivedFriendRequest[]> => {
  const { data } = await apiClient.get<ReceivedFriendRequest[]>('/api/friends/requests/received');
  return data;
};

// ===== 친구 요청 수락 / 거절 (204) =====
export const patchAcceptFriendRequest = async (requestId: number): Promise<void> => {
  await apiClient.patch(`/api/friends/requests/${requestId}/accept`);
};

export const patchRejectFriendRequest = async (requestId: number): Promise<void> => {
  await apiClient.patch(`/api/friends/requests/${requestId}/reject`);
};

// ===== 친구의 공개 아이디어 목록 (최신순) =====
export const getFriendIdeas = async (friendId: number): Promise<Idea[]> => {
  const { data } = await apiClient.get<Idea[]>(`/api/friends/${friendId}/ideas`);
  return data;
};

// 친구 아이디어 상세는 idea 도메인의 getIdea를 그대로 씀
