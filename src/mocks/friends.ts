import { fetchMockIdeaDetail, mapApiIdeaToCard } from './ideaCards';
import type { IdeaCard, IdeaDetail } from './ideaCards';

import {
  deleteFriend,
  deleteFriendRequest,
  getFriendIdeas,
  getFriends,
  getReceivedFriendRequests,
  getSentFriendRequests,
  postFriendRequest,
} from '@/api/friends';
import { getMemberSearch } from '@/api/member';
import { getIdeaLikeStatus } from '@/api/social';

// ===== 타입 =====
export interface Friend {
  id: string; // memberId
  nickname: string;
  profileImageUrl?: string;
}

// ===== 친구 목록 조회 (검색 안 했을 때 기본 목록) =====
export const fetchMockFriends = async (): Promise<Friend[]> => {
  const friends = await getFriends();

  return friends.map((friend) => ({
    id: String(friend.memberId),
    nickname: friend.nickname,
    profileImageUrl: friend.profileImageUrl ?? undefined,
  }));
};

// ===== 친구의 아이디어 목록 조회 (공개된 것만) =====
// 서버는 필터/정렬 파라미터 없이 최신순으로 전부 내려줘서 화면에서 거르고 정렬함
export const fetchMockFriendsIdeas = async (
  friendId: string,
  category?: string,
  sortBy?: 'latest' | 'oldest' | 'popular',
): Promise<IdeaCard[]> => {
  const ideas = (await getFriendIdeas(Number(friendId))).map(mapApiIdeaToCard);
  const filtered = category ? ideas.filter((idea) => idea.category === category) : ideas;

  if (sortBy === 'oldest') return [...filtered].reverse();
  if (sortBy === 'popular') return [...filtered].sort((a, b) => b.likeCount - a.likeCount);
  return filtered;
};

// ===== 친구 삭제 =====
export const deleteMockFriend = async (friendId: string): Promise<void> => {
  await deleteFriend(Number(friendId));
};

// ===== 친구의 아이디어 상세 조회 (내가 좋아요를 눌렀는지 포함) =====
export const fetchMockFriendIdeaDetail = async (ideaId: string): Promise<IdeaDetail> => {
  const [detail, like] = await Promise.all([
    fetchMockIdeaDetail(ideaId),
    getIdeaLikeStatus(Number(ideaId)),
  ]);

  return {
    ...detail,
    likedByMe: like.liked,
    likeCount: like.likeCount,
    commentCount: detail.comments.reduce((sum, comment) => sum + 1 + comment.replies.length, 0),
  };
};

// ===== 회원 검색 (친구 아닌 사람도 포함, 검색어로만 동작) =====
export interface SearchedUser {
  id: string; // memberId
  nickname: string;
  profileImageUrl?: string;
  // received: 상대가 나에게 보낸 요청이 대기 중 (알림에서 수락/거절)
  requestStatus: 'none' | 'requested' | 'received' | 'friend';
  requestId?: number; // 보낸 요청 취소에 필요
}

// 서버 검색 결과에는 친구 상태가 없어서 친구/보낸 요청/받은 요청 목록과 맞춰 계산함
export const searchMockUsers = async (searchQuery: string): Promise<SearchedUser[]> => {
  const [members, friends, sent, received] = await Promise.all([
    getMemberSearch(searchQuery),
    getFriends(),
    getSentFriendRequests(),
    getReceivedFriendRequests(),
  ]);

  return members.map((member) => {
    const sentRequest = sent.find((request) => request.receiverId === member.memberId);
    const requestStatus = friends.some((friend) => friend.memberId === member.memberId)
      ? 'friend'
      : sentRequest
        ? 'requested'
        : received.some((request) => request.requesterId === member.memberId)
          ? 'received'
          : 'none';

    return {
      id: String(member.memberId),
      nickname: member.nickname,
      profileImageUrl: member.profileImageUrl ?? undefined,
      requestStatus,
      requestId: sentRequest?.requestId,
    };
  });
};

// ===== 친구 요청 보내기 (내가 남에게) =====
// 신청 응답에 본문이 없어서, 취소할 때 필요한 요청 번호는 보낸 요청 목록에서 찾음
export const sendMockFriendRequest = async (targetMemberId: string): Promise<number | undefined> => {
  await postFriendRequest({ receiverId: Number(targetMemberId) });

  try {
    const sent = await getSentFriendRequests();
    return sent.find((request) => request.receiverId === Number(targetMemberId))?.requestId;
  } catch {
    // 신청 자체는 성공했으므로 번호를 못 받아도 실패로 처리하지 않음(취소 시 다시 찾음)
    return undefined;
  }
};

// ===== 친구 요청 취소 (내가 보낸 요청을 내가 취소) =====
export const cancelMockFriendRequest = async (
  targetMemberId: string,
  requestId?: number,
): Promise<void> => {
  const id =
    requestId ??
    (await getSentFriendRequests()).find(
      (request) => request.receiverId === Number(targetMemberId),
    )?.requestId;

  if (id !== undefined) await deleteFriendRequest(id);
};

// ===== 친구 요청 수락/거절 (알림에서) =====
// TODO: 알림 연동 때 실제 API(patchAccept/RejectFriendRequest)로 바꿈 — 지금 알림 목록은 아직 mock
export const acceptMockFriendRequest = async (
  _requestId: string,
  _requester: { userId: string; nickname: string; profileImageUrl?: string },
): Promise<{ success: boolean }> => {
  await new Promise((r) => setTimeout(r, 300));
  return { success: true };
};

export const rejectMockFriendRequest = async (
  _requestId: string,
): Promise<{ success: boolean }> => {
  await new Promise((r) => setTimeout(r, 300));
  return { success: true };
};
