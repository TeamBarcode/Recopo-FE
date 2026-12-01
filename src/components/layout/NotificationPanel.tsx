import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';

import { tokens } from '@/styles/tokens';
import {
    fetchMockNotifications,
    getMockNotificationPath,
    markMockNotificationRead,
    markAllMockNotificationsRead,
} from '@/mocks/notifications';
import type { Notification } from '@/mocks/notifications';
import { acceptMockFriendRequest, rejectMockFriendRequest } from '@/mocks/friends';
import { useFriendsRefreshStore } from '@/store/friendsRefreshStore';
import { getApiErrorMessage } from '@/utils/apiError';
import Avatar from '@/components/common/Avatar';
import Loading from '@/components/common/Loading';
import ErrorState from '@/components/common/ErrorState';
import Modal from '@/components/common/Modal';
import acceptIcon from '@/assets/notification-accept.svg';
import rejectIcon from '@/assets/notification-reject.svg';
import chevronIcon from '@/assets/notification-chevron.svg';

interface NotificationPanelProps {
    onNavigate: () => void;
    // 알림창에서 목록을 확인했음을 헤더에 알림 (빨간 점이 다시 켜지지 않게)
    onLoaded: (notificationIds: number[]) => void;
}

// "더 많이 보기"를 누르기 전에 보여줄 개수
const PREVIEW_COUNT = 5;

type GroupLabel = '오늘' | '어제' | '그저께' | '최근 7일' | '예전';

// createdAt('YYYY.MM.DD')과 오늘 날짜를 비교해서 그룹 라벨을 정함
const getGroupLabel = (createdAt: string): GroupLabel => {
    const [y, m, d] = createdAt.split('.').map(Number);
    const created = new Date(y, (m ?? 1) - 1, d ?? 1);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    created.setHours(0, 0, 0, 0);

    const diffDays = Math.round((today.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays <= 0) return '오늘';
    if (diffDays === 1) return '어제';
    if (diffDays === 2) return '그저께';
    if (diffDays <= 7) return '최근 7일';
    return '예전';
};

const GROUP_ORDER: GroupLabel[] = ['오늘', '어제', '그저께', '최근 7일', '예전'];

function groupNotifications(notifications: Notification[]) {
    const groups = new Map<GroupLabel, Notification[]>();
    notifications.forEach((n) => {
        const label = getGroupLabel(n.createdAt);
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(n);
    });
    return GROUP_ORDER.filter((label) => groups.has(label)).map((label) => ({
        label,
        items: groups.get(label)!,
    }));
}

// 알림 타입별로 [닉네임(semibold)] + [연결 문구(light)] + [대상 텍스트(regular)] 조합을 렌더링
function NotificationMessageContent({ notification }: { notification: Notification }) {
    const actor = <ActorName>{notification.actorNickname}</ActorName>;

    switch (notification.type) {
        case 'FRIEND_REQUEST_ACCEPTED':
            return <>{actor}<LightText>님이 친구 요청을 수락했어요</LightText></>;
        case 'FRIEND_REQUEST_RECEIVED':
            return <>{actor}<LightText>님이 친구 요청을 보냈어요</LightText></>;
        case 'IDEA_LIKED':
            return notification.ideaTitle
                ? <>{actor}<LightText>님이 회원님의 아이디어를 좋아해요: </LightText><TargetText>{notification.ideaTitle}</TargetText></>
                : <>{actor}<LightText>님이 회원님의 아이디어를 좋아해요</LightText></>;
        case 'IDEA_COMMENTED':
            return <>{actor}<LightText>님이 댓글을 남겼어요</LightText></>;
        case 'REPLY_ADDED':
            return <>{actor}<LightText>님이 답글을 남겼어요</LightText></>;
        default:
            return null;
    }
}

function NotificationPanel({ onNavigate, onLoaded }: NotificationPanelProps) {
    const navigate = useNavigate();
    const refreshFriends = useFriendsRefreshStore((state) => state.refreshFriends);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    // "더 보기"를 누르기 전까지는 스크롤 자체가 생기면 안 되므로, 누른 뒤에만 패널 높이를 제한함
    const [isExpanded, setIsExpanded] = useState(false);
    // "더 보기"를 누르기 직전(=5개만 보이던 상태)의 실제 렌더링 높이를 그대로 고정값으로 씀 —
    // 그래야 클릭 전후로 패널 자체 높이는 안 변하고 늘어난 항목은 그 안에서만 스크롤됨
    const [fixedHeight, setFixedHeight] = useState<number | null>(null);
    const listScrollRef = useRef<HTMLDivElement>(null);
    const [actionTarget, setActionTarget] = useState<{ notification: Notification; action: 'accept' | 'reject' } | null>(null);
    const [failedMessage, setFailedMessage] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [retryCount, setRetryCount] = useState(0);
    // 알림 항목마다 독립적으로 연타 방지해야 해서(다른 알림은 계속 클릭 가능해야 함) id를 담는 Set으로 관리
    const processingNotificationIdsRef = useRef<Set<string>>(new Set());
    const isActionProcessingRef = useRef(false);
    const isMarkingAllRef = useRef(false);

    useEffect(() => {
        let isStale = false;
        fetchMockNotifications()
            .then((list) => {
                if (isStale) return;
                setError(null);
                setNotifications(list);
                setIsLoading(false);
                onLoaded(list.map((n) => Number(n.id)));
            })
            .catch(() => {
                if (isStale) return;
                setError('알림을 불러오지 못했어요');
                setIsLoading(false);
            });
        return () => {
            isStale = true;
        };
    }, [retryCount, onLoaded]);

    // 전체 목록은 이미 받아왔으므로, 숨겨둔 나머지를 펼쳐서 패널 안에서 스크롤로 확인하게 함
    const handleLoadMore = () => {
        if (listScrollRef.current) {
            setFixedHeight(listScrollRef.current.offsetHeight);
        }
        setIsExpanded(true);
    };

    const handleMarkAllRead = async () => {
        if (isMarkingAllRef.current) return;
        isMarkingAllRef.current = true;
        try {
            await markAllMockNotificationsRead();
            // 아직 처리하지 않은 친구 요청은 남겨둠
            setNotifications((prev) => prev.filter((n) => n.type === 'FRIEND_REQUEST_RECEIVED'));
        } catch {
            setFailedMessage('처리에 실패했어요.\n다시 시도해주세요');
        } finally {
            isMarkingAllRef.current = false;
        }
    };

    // 알림 클릭 시: 읽음 처리 후 목록에서 제거 + 타입별로 관련 화면으로 이동
    const handleClickNotification = async (notification: Notification) => {
        // 친구 요청은 눌러서 사라지면 수락할 방법이 없어지므로 수락/거절 버튼으로만 처리
        if (notification.type === 'FRIEND_REQUEST_RECEIVED') return;
        if (processingNotificationIdsRef.current.has(notification.id)) return;
        processingNotificationIdsRef.current.add(notification.id);

        let path: string | null;
        try {
            path = await getMockNotificationPath(notification);
            await markMockNotificationRead(notification.id);
        } catch {
            setFailedMessage('처리에 실패했어요.\n다시 시도해주세요');
            return;
        } finally {
            processingNotificationIdsRef.current.delete(notification.id);
        }
        setNotifications((prev) => prev.filter((n) => n.id !== notification.id));

        if (path) {
            navigate(path);
            onNavigate();
        }
    };

    const handleRequestAction = (
        event: React.MouseEvent,
        notification: Notification,
        action: 'accept' | 'reject',
    ) => {
        event.stopPropagation();
        setActionTarget({ notification, action });
    };

    const handleConfirmAction = async () => {
        if (!actionTarget || isActionProcessingRef.current) return;
        const { notification, action } = actionTarget;
        if (!notification.relatedRequestId) return;

        isActionProcessingRef.current = true;
        setActionTarget(null);
        try {
            if (action === 'accept') {
                await acceptMockFriendRequest(notification.relatedRequestId);
                refreshFriends();
            } else {
                await rejectMockFriendRequest(notification.relatedRequestId);
            }
            // 수락/거절하면 서버가 이 알림을 지우므로 읽음 처리는 따로 하지 않음
            setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
        } catch (err) {
            setFailedMessage(getApiErrorMessage(err, '처리에 실패했어요.\n다시 시도해주세요'));
            // 상대가 요청을 취소한 경우 등을 반영하도록 목록을 다시 불러옴
            setRetryCount((count) => count + 1);
        } finally {
            isActionProcessingRef.current = false;
        }
    };

    const visibleNotifications = isExpanded ? notifications : notifications.slice(0, PREVIEW_COUNT);
    const hasMore = !isExpanded && notifications.length > PREVIEW_COUNT;
    const groups = groupNotifications(visibleNotifications);

    const confirmMessage = actionTarget
        ? `${actionTarget.notification.actorNickname}님의 친구 요청을 ${
              actionTarget.action === 'accept' ? '수락할까요?' : '정말 거절하시겠어요?'
          }`
        : '';

    return (
        <Panel role="dialog" aria-label="알림">
            <TopBar>
                <PanelTitle>알림</PanelTitle>
                <MarkAllReadButton type="button" onClick={handleMarkAllRead}>
                    모두 읽음
                </MarkAllReadButton>
            </TopBar>

            <Divider />

            <ListScroll ref={listScrollRef} $expanded={isExpanded} $fixedHeight={fixedHeight ?? undefined}>
                {isLoading && <Loading size={36} label="" minHeight="80px" />}

                {error && (
                    <ErrorState
                        title={error}
                        actionLabel="다시 시도"
                        onAction={() => setRetryCount((count) => count + 1)}
                        minHeight="120px"
                    />
                )}

                {!isLoading && !error && groups.length === 0 && <EmptyText>알림이 없어요</EmptyText>}

                {!isLoading && !error && groups.map((group) => (
                    <Group key={group.label}>
                        <GroupLabelText>{group.label}</GroupLabelText>
                        {group.items.map((notification) => {
                            const showActions =
                                notification.type === 'FRIEND_REQUEST_RECEIVED' && notification.relatedRequestId;

                            return (
                                <NotificationRow
                                    key={notification.id}
                                    $clickable={notification.type !== 'FRIEND_REQUEST_RECEIVED'}
                                    onClick={() => handleClickNotification(notification)}
                                >
                                    <Avatar size="sm" src={notification.actorProfileImageUrl} />
                                    <NotificationMessage>
                                        <NotificationMessageContent notification={notification} />
                                    </NotificationMessage>
                                    {showActions && (
                                        <ActionRow>
                                            <ActionButton
                                                type="button"
                                                aria-label="수락"
                                                onClick={(e) => handleRequestAction(e, notification, 'accept')}
                                            >
                                                <img src={acceptIcon} alt="" />
                                            </ActionButton>
                                            <ActionButton
                                                type="button"
                                                aria-label="거절"
                                                onClick={(e) => handleRequestAction(e, notification, 'reject')}
                                            >
                                                <img src={rejectIcon} alt="" />
                                            </ActionButton>
                                        </ActionRow>
                                    )}
                                </NotificationRow>
                            );
                        })}
                    </Group>
                ))}

                {!error && hasMore && (
                    <LoadMoreButton type="button" onClick={handleLoadMore}>
                        더 많이 보기 <img src={chevronIcon} alt="" />
                    </LoadMoreButton>
                )}
            </ListScroll>

            <Modal
                type="confirm"
                isOpen={!!actionTarget}
                onClose={() => setActionTarget(null)}
                onConfirm={() => handleConfirmAction()}
                message={confirmMessage}
            />
            <Modal
                type="confirm"
                isOpen={failedMessage !== null}
                onClose={() => setFailedMessage(null)}
                message={failedMessage ?? ''}
                cancelText="닫기"
            />
        </Panel>
    );
}

export default NotificationPanel;

/* 스크롤은 이 Panel이 아니라 안쪽 ListScroll에서만 일어남 — Panel에 overflow와
   border-radius를 같이 주면 스크롤바 위아래가 둥근 모서리에 잘려 보이는 문제가 있어서
   (표준 scrollbar-color 렌더링에서는 트랙에 margin을 줘도 무시됨), 아예 모서리가
   둥글지 않은 별도 박스에서 스크롤하도록 분리함 */
const Panel = styled.div`
    position: absolute;
    top: calc(100% + 12px);
    right: -12px;
    width: 352px;
    background: ${tokens.colors.background};
    border-radius: ${tokens.radius.md};
    box-shadow: 0px 4px 20px rgba(0, 0, 0, 0.15);
    padding: 16px 0;
    z-index: 1000;

    /* 좁은 화면에서는 알림 아이콘 기준 절대배치라 패널이 화면 왼쪽으로 잘려 나가서,
       뷰포트 기준 고정폭으로 전환함(헤더 높이 120px + 12px 간격) */
    @media (max-width: 480px) {
        position: fixed;
        top: 132px;
        left: 12px;
        right: 12px;
        width: auto;
    }
`;

const ListScroll = styled.div<{ $expanded: boolean; $fixedHeight?: number }>`
    /* "더 보기"를 누르기 전까지는 내용만큼 자연스럽게 늘어나다가(스크롤 없음),
       누른 순간의 높이를 그대로 고정값으로 박아서 그 이후엔 패널 높이가 안 변하고
       늘어난 항목만 이 안에서 스크롤되게 함 */
    ${({ $expanded, $fixedHeight }) =>
        $expanded && $fixedHeight ? `height: ${$fixedHeight}px;` : ''}
    /* 뷰포트가 낮을 때 패널이 화면 아래로 잘려서 "더 보기"조차 못 누르는 문제 방지 —
       헤더/상단바/구분선/패딩이 차지하는 공간(대략 200px)을 뺀 나머지를 넘지 않게 함 */
    max-height: calc(100vh - 200px);
    overflow-y: auto;
    /* 스크롤바는 패널 오른쪽 끝에 여백 없이 딱 붙게 두고(padding은 스크롤바 바깥이 아니라
       안쪽 콘텐츠에만 적용됨), 콘텐츠만 좌우 패딩으로 다른 요소들과 맞춤 */
    padding-left: 20px;
    padding-right: 14px;

    /* 얇고 옅은 스크롤바 */
    scrollbar-width: thin;
    scrollbar-color: ${tokens.colors.border.secondary} transparent;

    &::-webkit-scrollbar {
        width: 6px;
    }
    &::-webkit-scrollbar-track {
        background: transparent;
    }
    &::-webkit-scrollbar-thumb {
        background-color: ${tokens.colors.border.secondary};
        border-radius: 9999px;
    }
`;

const TopBar = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
`;

const PanelTitle = styled.div`
    font-size: ${tokens.fontSize.xl};
`;

const MarkAllReadButton = styled.button`
    border: 1px solid ${tokens.colors.border.secondary};
    border-radius: ${tokens.radius.xs};
    background: ${tokens.colors.background};
    padding: 6px 12px;
    font-size: ${tokens.fontSize.md};
    cursor: pointer;

    &:active {
        opacity: 0.6;
    }
`;

const Divider = styled.div`
    height: 1px;
    background: #dddddd;
    margin: 12px 20px 20px;
`;

const EmptyText = styled.div`
    text-align: center;
    padding: 24px 0;
    font-size: ${tokens.fontSize.md};
    color: ${tokens.colors.text.extraLight};
`;

const Group = styled.div`
    & + & {
        margin-top: 16px;
    }
`;

const GroupLabelText = styled.div`
    font-size: 13px;
    font-weight: ${tokens.fontWeight.light};
    color: ${tokens.colors.text.extraLight};
    margin-bottom: 8px;
`;

const NotificationRow = styled.div<{ $clickable: boolean }>`
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
`;

const NotificationMessage = styled.div`
    flex: 1;
    min-width: 0;
    font-size: 13px;
    line-height: 1.26;
    color: ${tokens.colors.text.primary};

    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
`;

const ActorName = styled.span`
    font-weight: ${tokens.fontWeight.semibold};
`;

const LightText = styled.span`
    font-weight: ${tokens.fontWeight.light};
`;

const TargetText = styled.span`
    font-weight: ${tokens.fontWeight.regular};
`;

const ActionRow = styled.div`
    display: flex;
    gap: 10px;
    flex-shrink: 0;
`;

const ActionButton = styled.button`
    border: none;
    background: transparent;
    padding: 4px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;

    &:active {
        opacity: 0.6;
    }
`;

const LoadMoreButton = styled.button`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 100%;
    margin-top: 12px;
    border: none;
    background: transparent;
    font-size: 13px;
    color: ${tokens.colors.text.primary};
    cursor: pointer;
`;
