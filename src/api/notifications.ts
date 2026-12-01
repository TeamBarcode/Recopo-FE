import { apiClient } from './client';

// 백엔드 실제 코드(NotificationController/NotificationResponse) 기준
export interface NotificationResponse {
  notificationId: number;
  type: 'LIKE' | 'COMMENT' | 'REPLY' | 'FRIEND_REQUEST' | 'FRIEND_REQUEST_ACCEPTED';
  // 서버가 완성해서 주는 한국어 안내 문장 (댓글 내용은 들어있지 않음)
  content: string;
  // LIKE/COMMENT/REPLY는 아이디어 번호, FRIEND_REQUEST(_ACCEPTED)는 친구 요청 번호
  targetId: number;
  targetType: 'IDEA' | 'COMMENT' | 'FRIEND_REQUEST';
  actorId: number;
  actorNickname: string;
  actorProfileImageUrl: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
  // COMMENT/REPLY에만 들어옴
  commentId: number | null;
}

// ===== 알림 목록 조회 (읽은 것 포함 전체, 최신순) =====
export const getNotifications = async (): Promise<NotificationResponse[]> => {
  const { data } = await apiClient.get<NotificationResponse[]>('/api/notifications');
  return data;
};

// ===== 알림 하나 읽음 처리 (204) =====
export const patchNotificationRead = async (notificationId: number): Promise<void> => {
  await apiClient.patch(`/api/notifications/${notificationId}/read`);
};

// ===== 모두 읽음 처리 (204) =====
export const patchAllNotificationsRead = async (): Promise<void> => {
  await apiClient.patch('/api/notifications/read-all');
};
