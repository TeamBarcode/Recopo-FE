import { formatMockDate } from './ideaCards';

import { getIdeas } from '@/api/idea';
import {
    getNotifications,
    patchAllNotificationsRead,
    patchNotificationRead,
} from '@/api/notifications';
import type { NotificationResponse } from '@/api/notifications';
import { parseServerDate } from '@/utils/date';

// ===== 타입 =====
export interface Notification {
    id: string;
    type:
        | 'FRIEND_REQUEST_ACCEPTED'
        | 'FRIEND_REQUEST_RECEIVED'
        | 'IDEA_LIKED'
        | 'IDEA_COMMENTED'
        | 'REPLY_ADDED';
    actorNickname: string;
    actorProfileImageUrl?: string;
    createdAt: string; // YYYY.MM.DD
    relatedRequestId?: string; // FRIEND_REQUEST_RECEIVED 수락/거절용
    friendId?: string; // FRIEND_REQUEST_ACCEPTED 클릭 시 이동할 친구 id
    ideaId?: string; // IDEA_LIKED / IDEA_COMMENTED / REPLY_ADDED 클릭 시 이동할 아이디어 id
    commentId?: string; // IDEA_COMMENTED / REPLY_ADDED 클릭 시 스크롤될 댓글 id
    ideaTitle?: string; // IDEA_LIKED 표시용
}

const typeMap = {
    LIKE: 'IDEA_LIKED',
    COMMENT: 'IDEA_COMMENTED',
    REPLY: 'REPLY_ADDED',
    FRIEND_REQUEST: 'FRIEND_REQUEST_RECEIVED',
    FRIEND_REQUEST_ACCEPTED: 'FRIEND_REQUEST_ACCEPTED',
} as const;

const mapNotification = (item: NotificationResponse): Notification => {
    const isIdeaTarget = item.type === 'LIKE' || item.type === 'COMMENT' || item.type === 'REPLY';

    return {
        id: String(item.notificationId),
        type: typeMap[item.type],
        actorNickname: item.actorNickname,
        actorProfileImageUrl: item.actorProfileImageUrl ?? undefined,
        createdAt: formatMockDate(parseServerDate(item.createdAt)),
        relatedRequestId: item.type === 'FRIEND_REQUEST' ? String(item.targetId) : undefined,
        friendId: item.type === 'FRIEND_REQUEST_ACCEPTED' ? String(item.actorId) : undefined,
        ideaId: isIdeaTarget ? String(item.targetId) : undefined,
        commentId: item.commentId ? String(item.commentId) : undefined,
        // 아이디어 제목은 따로 오지 않고 좋아요 안내 문장의 「 」 안에만 있음
        ideaTitle: item.type === 'LIKE' ? item.content.match(/「(.*)」/)?.[1] : undefined,
    };
};

// ===== 알림 목록 조회 =====
// 안 읽은 알림만 보여줌. 단, 친구 요청은 수락/거절할 곳이 알림창뿐이라 읽음 처리돼도 계속 보여줌
// (수락/거절/취소하면 서버가 그 알림을 지움)
export const fetchMockNotifications = async (): Promise<Notification[]> => {
    const notifications = await getNotifications();

    return notifications
        .filter((item) => !item.read || item.type === 'FRIEND_REQUEST')
        .map(mapNotification);
};

// ===== 가장 최근의 안 읽은 알림 번호 (헤더의 빨간 점용, 없으면 null) =====
export const fetchLatestUnreadNotificationId = async (): Promise<number | null> => {
    const ids = (await getNotifications())
        .filter((item) => !item.read)
        .map((item) => item.notificationId);

    return ids.length > 0 ? Math.max(...ids) : null;
};

// ===== 알림을 눌렀을 때 이동할 주소 =====
export const getMockNotificationPath = async (notification: Notification): Promise<string | null> => {
    const { type, friendId, ideaId, commentId } = notification;

    if (type === 'FRIEND_REQUEST_ACCEPTED') {
        return friendId ? `/friends?friendId=${friendId}` : null;
    }
    if (!ideaId) return null;
    if (type === 'IDEA_LIKED') return `/ideas/${ideaId}`;

    const commentQuery = `openComments=1${commentId ? `&commentId=${commentId}` : ''}`;

    // 답글 알림은 내가 친구의 아이디어에 단 댓글에도 올 수 있음. 아이디어 응답에 작성자 정보가 없어서
    // 내 아이디어 목록에 있는지로 판단하고, 남의 아이디어면 친구 화면에서 열어줌
    if (type === 'REPLY_ADDED') {
        const myIdeas = await getIdeas();
        if (!myIdeas.some((idea) => String(idea.ideaId) === ideaId)) {
            return `/friends?ideaId=${ideaId}&${commentQuery}`;
        }
    }

    return `/ideas/${ideaId}?${commentQuery}`;
};

// ===== 알림 하나 읽음 처리 =====
export const markMockNotificationRead = async (notificationId: string): Promise<void> => {
    await patchNotificationRead(Number(notificationId));
};

// ===== 모두 읽음 처리 =====
export const markAllMockNotificationsRead = async (): Promise<void> => {
    await patchAllNotificationsRead();
};
