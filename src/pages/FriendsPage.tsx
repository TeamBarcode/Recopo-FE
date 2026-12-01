import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';

import { tokens } from '@/styles/tokens';
import {
    fetchMockFriends,
    searchMockUsers,
    sendMockFriendRequest,
    cancelMockFriendRequest,
    deleteMockFriend,
    fetchMockFriendsIdeas,
    fetchMockFriendIdeaDetail,
} from '@/mocks/friends';
import type { Friend, SearchedUser } from '@/mocks/friends';
import {
    createMockComment,
    deleteMockComment,
    createMockReply,
    likeMockIdea,
    unlikeMockIdea,
} from '@/mocks/ideaCards';
import type { IdeaCard as IdeaCardData, IdeaDetail, Comment } from '@/mocks/ideaCards';
import { useMyProfileStore } from '@/store/myProfileStore';
import { getApiErrorMessage } from '@/utils/apiError';
import { useFriendsRefreshStore } from '@/store/friendsRefreshStore';
import type { Category } from '@/components/common/Tag';
import Avatar from '@/components/common/Avatar';
import Button from '@/components/common/Button';
import Dropdown from '@/components/common/Dropdown';
import IconButton from '@/components/common/IconButton';
import Loading from '@/components/common/Loading';
import ErrorState from '@/components/common/ErrorState';
import Modal from '@/components/common/Modal';
import Tag from '@/components/common/Tag';
import IdeaCard from '@/features/idea/IdeaCard';
import heartIcon from '@/assets/idea-heart.svg';
import commentIcon from '@/assets/idea-comment.svg';
import searchIcon from '@/assets/search.svg';
import closeIcon from '@/assets/closeButton.svg';
import clipIcon from '@/assets/idea-clip.svg';
import sendArrowIcon from '@/assets/comment-send-arrow.svg';
import recobotHappy from '@/assets/recobot-happy.svg';
import friendAddIcon from '@/assets/friend-add.svg';

const CATEGORY_OPTIONS = [
    '콘텐츠/미디어', '생활', '건강', '업무/도구', '개발/디자인', '사람', '기타',
];

const SORT_OPTIONS = ['최신 순', '오래된 순', '좋아요 순'];

function FriendsPage() {
    const [friends, setFriends] = useState<Friend[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [searchResults, setSearchResults] = useState<SearchedUser[] | null>(null);

    const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
    const [friendIdeas, setFriendIdeas] = useState<IdeaCardData[]>([]);
    const [ideaCategory, setIdeaCategory] = useState('');
    // 정렬 드롭다운은 처음엔 '정렬' 플레이스홀더로 보여주되, 실제 정렬은 최신순을 기본 적용함
    const [ideaSort, setIdeaSort] = useState('최신 순');
    const [ideaSortTouched, setIdeaSortTouched] = useState(false);

    const [openIdea, setOpenIdea] = useState<IdeaDetail | null>(null);
    const [isCommentDrawerOpen, setIsCommentDrawerOpen] = useState(false);
    const [isLoadingFriends, setIsLoadingFriends] = useState(true);
    // effect 안에서 동기적으로 setState(true)를 호출하지 않기 위해, 로딩 여부를
    // "지금 보여줄 조건(친구+카테고리+정렬)"과 "마지막으로 로드 완료된 조건"을 비교해서 파생시킴
    const [loadedIdeasKey, setLoadedIdeasKey] = useState<string | null>(null);
    const [isLoadingIdea, setIsLoadingIdea] = useState(false);
    const [openIdeaError, setOpenIdeaError] = useState<string | null>(null);

    const [cancelTarget, setCancelTarget] = useState<SearchedUser | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Friend | null>(null);
    const [failedMessage, setFailedMessage] = useState<string | null>(null);
    const [friendsError, setFriendsError] = useState<string | null>(null);
    const [friendsRetryCount, setFriendsRetryCount] = useState(0);
    const [ideasError, setIdeasError] = useState<string | null>(null);
    const isDeletingFriendRef = useRef(false);
    const requestingUserIdsRef = useRef<Set<string>>(new Set());
    const isLikingRef = useRef(false);
    // 모달을 닫거나 다른 아이디어를 연 뒤에 늦게 도착한 응답은 무시하기 위한 번호
    const openIdeaSeqRef = useRef(0);
    const [openFriendMenuId, setOpenFriendMenuId] = useState<string | null>(null);
    // 댓글/답글 알림으로 들어왔을 때 스크롤해서 표시할 댓글 번호
    const [highlightCommentId, setHighlightCommentId] = useState<string | undefined>(undefined);
    const friendsVersion = useFriendsRefreshStore((state) => state.version);

    const [searchParams, setSearchParams] = useSearchParams();

    useEffect(() => {
        fetchMockFriends()
            .then((list) => {
                setFriendsError(null);
                setFriends(list);
                setIsLoadingFriends(false);
            })
            .catch(() => setFriendsError('친구 목록을 불러오지 못했어요'));
    }, [friendsRetryCount, friendsVersion]);

    const handleOpenIdea = async (ideaId: string) => {
        const seq = ++openIdeaSeqRef.current;
        setHighlightCommentId(undefined);
        setIsLoadingIdea(true);
        setOpenIdeaError(null);
        try {
            const detail = await fetchMockFriendIdeaDetail(ideaId);
            if (openIdeaSeqRef.current === seq) setOpenIdea(detail);
        } catch (err) {
            if (openIdeaSeqRef.current === seq) {
                setOpenIdeaError((err as { message?: string })?.message ?? '아이디어를 불러오지 못했어요');
            }
        } finally {
            if (openIdeaSeqRef.current === seq) setIsLoadingIdea(false);
        }
    };

    // 알림/마이페이지에서 넘어온 경우의 처리
    // - ?friendId=xxx(&ideaId=yyy): 해당 친구를 선택하고, ideaId가 있으면 아이디어 상세 모달도 엶
    // - ?ideaId=yyy&openComments=1&commentId=zzz: (답글 알림) 아이디어 모달을 댓글창까지 열어서 보여줌
    // 친구 화면에 이미 있는 상태에서 알림을 눌러도 동작해야 해서 주소가 바뀔 때마다 확인함
    useEffect(() => {
        const friendId = searchParams.get('friendId');
        const ideaId = searchParams.get('ideaId');
        if (!friendId && !ideaId) return;

        const openComments = searchParams.get('openComments');
        const commentId = searchParams.get('commentId') ?? undefined;

        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                ['friendId', 'ideaId', 'openComments', 'commentId'].forEach((key) => next.delete(key));
                return next;
            },
            { replace: true },
        );

        if (!friendId) {
            if (!ideaId) return;
            // eslint-disable-next-line react-hooks/set-state-in-effect
            handleOpenIdea(ideaId);
            setHighlightCommentId(commentId);
            setIsCommentDrawerOpen(!!openComments);
            return;
        }

        // 방금 친구가 된 사람도 찾을 수 있게 친구 목록을 새로 불러온 뒤 선택함 (실패 안내는 위 목록 조회가 담당)
        fetchMockFriends()
            .then((list) => {
                setFriendsError(null);
                setFriends(list);
                setIsLoadingFriends(false);

                const target = list.find((friend) => friend.id === friendId);
                if (!target) return;

                setSelectedFriend(target);
                setIdeaCategory('');
                setIdeaSort('최신 순');
                setIdeaSortTouched(false);
                if (ideaId) handleOpenIdea(ideaId);
            })
            .catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    const ideasKey = selectedFriend ? `${selectedFriend.id}|${ideaCategory}|${ideaSort}` : null;
    const isLoadingIdeas = !!selectedFriend && loadedIdeasKey !== ideasKey;

    useEffect(() => {
        if (!selectedFriend || !ideasKey) return;
        const sortBy = ideaSort === '최신 순' ? 'latest' : ideaSort === '오래된 순' ? 'oldest' : ideaSort === '좋아요 순' ? 'popular' : undefined;
        // 친구나 필터를 빠르게 바꾸면 이전 요청의 응답은 버림
        let isStale = false;
        fetchMockFriendsIdeas(selectedFriend.id, ideaCategory || undefined, sortBy)
            .then((ideas) => {
                if (isStale) return;
                setIdeasError(null);
                setFriendIdeas(ideas);
                setLoadedIdeasKey(ideasKey);
            })
            .catch(() => {
                if (isStale) return;
                setIdeasError('아이디어를 불러오지 못했어요');
                setLoadedIdeasKey(ideasKey);
            });
        return () => {
            isStale = true;
        };
    }, [selectedFriend, ideaCategory, ideaSort, ideasKey]);

    const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const query = searchInput.trim();
        if (!query) return;
        try {
            setSearchResults(await searchMockUsers(query));
        } catch {
            setFailedMessage('검색에 실패했어요.\n다시 시도해주세요');
        }
    };

    const handleCloseSearch = () => {
        setSearchResults(null);
        setSearchInput('');
    };

    const updateSearchedUser = (userId: string, changes: Partial<SearchedUser>) => {
        setSearchResults((prev) =>
            prev ? prev.map((user) => (user.id === userId ? { ...user, ...changes } : user)) : prev,
        );
    };

    const handleSendRequest = async (targetUser: SearchedUser) => {
        if (requestingUserIdsRef.current.has(targetUser.id)) return;
        requestingUserIdsRef.current.add(targetUser.id);
        try {
            const requestId = await sendMockFriendRequest(targetUser.id);
            updateSearchedUser(targetUser.id, { requestStatus: 'requested', requestId });
        } catch (error) {
            setFailedMessage(getApiErrorMessage(error, '친구 요청에 실패했어요.\n다시 시도해주세요'));
        } finally {
            requestingUserIdsRef.current.delete(targetUser.id);
        }
    };

    const handleConfirmCancelRequest = async () => {
        const target = cancelTarget;
        if (!target || requestingUserIdsRef.current.has(target.id)) return;
        requestingUserIdsRef.current.add(target.id);
        setCancelTarget(null);
        try {
            await cancelMockFriendRequest(target.id, target.requestId);
            updateSearchedUser(target.id, { requestStatus: 'none', requestId: undefined });
        } catch (error) {
            setFailedMessage(getApiErrorMessage(error, '요청 취소에 실패했어요.\n다시 시도해주세요'));
        } finally {
            requestingUserIdsRef.current.delete(target.id);
        }
    };

    const handleSelectFriend = (friend: Friend) => {
        setSelectedFriend(friend);
        setIdeaCategory('');
        setIdeaSort('');
    };

    const handleConfirmDeleteFriend = async () => {
        const friend = deleteTarget;
        if (!friend || isDeletingFriendRef.current) return;
        isDeletingFriendRef.current = true;
        setDeleteTarget(null);
        try {
            await deleteMockFriend(friend.id);
            setFriends((prev) => prev.filter((f) => f.id !== friend.id));
            if (selectedFriend?.id === friend.id) {
                setSelectedFriend(null);
                setFriendIdeas([]);
            }
        } catch (error) {
            setFailedMessage(getApiErrorMessage(error, '삭제에 실패했어요.\n다시 시도해주세요'));
        } finally {
            isDeletingFriendRef.current = false;
        }
    };

    const handleRequestDeleteFriend = (friend: Friend) => {
        setDeleteTarget(friend);
        setOpenFriendMenuId(null);
    };

    const handleCloseIdeaModal = () => {
        openIdeaSeqRef.current += 1;
        setOpenIdea(null);
        setHighlightCommentId(undefined);
        setIsCommentDrawerOpen(false);
        setOpenIdeaError(null);
        setIsLoadingIdea(false);
    };

    const handleToggleLike = async () => {
        if (!openIdea || isLikingRef.current) return;
        isLikingRef.current = true;
        const { id, likedByMe } = openIdea;
        try {
            const result = likedByMe ? await unlikeMockIdea(id) : await likeMockIdea(id);
            setOpenIdea((prev) =>
                prev?.id === id ? { ...prev, likedByMe: result.liked, likeCount: result.likeCount } : prev,
            );
            setFriendIdeas((prev) =>
                prev.map((idea) => (idea.id === id ? { ...idea, likeCount: result.likeCount } : idea)),
            );
        } catch (error) {
            setFailedMessage(getApiErrorMessage(error, '좋아요 처리에 실패했어요.\n다시 시도해주세요'));
        } finally {
            isLikingRef.current = false;
        }
    };

    const recommendedRepo = openIdea?.recoBotResult[0];

    return (
        <Wrapper>
            <Sidebar>
                <SearchForm onSubmit={handleSearch} role="search">
                    <SearchInput
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="친구를 찾아보세요"
                        aria-label="친구 검색"
                    />
                    <SearchButton type="submit" aria-label="검색">
                        <img src={searchIcon} alt="" />
                    </SearchButton>
                </SearchForm>

                <ListPanel>
                    {searchResults ? (
                        <>
                            <PanelHeaderRow>
                                <PanelTitle>검색 결과</PanelTitle>
                                <CloseButton type="button" onClick={handleCloseSearch} aria-label="검색 결과 닫기">
                                    <img src={closeIcon} alt="" />
                                </CloseButton>
                            </PanelHeaderRow>
                            <Divider />
                            <FriendListScroll>
                                {searchResults.map((user) => (
                                    <ResultRow key={user.id}>
                                        <Avatar size="sm" src={user.profileImageUrl} />
                                        <UserText>
                                            <UserNickname>{user.nickname}</UserNickname>
                                        </UserText>
                                        {user.requestStatus === 'none' && (
                                            <IconButton
                                                size="sm"
                                                ariaLabel="친구 추가"
                                                onClick={() => handleSendRequest(user)}
                                                icon={<img src={friendAddIcon} alt="" />}
                                            />
                                        )}
                                        {user.requestStatus === 'requested' && (
                                            <StatusButton type="button" onClick={() => setCancelTarget(user)}>
                                                요청됨
                                            </StatusButton>
                                        )}
                                    </ResultRow>
                                ))}
                                {searchResults.length === 0 && <EmptyResultText>검색 결과가 없어요</EmptyResultText>}
                            </FriendListScroll>
                        </>
                    ) : (
                        <>
                            <PanelTitle>Friends ({friends.length})</PanelTitle>
                            <Divider />
                            {friendsError ? (
                                <ErrorState
                                    title={friendsError}
                                    actionLabel="다시 시도"
                                    onAction={() => setFriendsRetryCount((count) => count + 1)}
                                    minHeight="120px"
                                />
                            ) : (
                                isLoadingFriends && <Loading size={32} label="" minHeight="80px" />
                            )}
                            <FriendListScroll>
                                {!isLoadingFriends && friends.map((friend) => (
                                    <FriendRow key={friend.id} $active={selectedFriend?.id === friend.id}>
                                        <FriendRowMain type="button" onClick={() => handleSelectFriend(friend)}>
                                            <Avatar size="sm" src={friend.profileImageUrl} />
                                            <UserNickname>{friend.nickname}</UserNickname>
                                        </FriendRowMain>
                                        <FriendMenuWrapper>
                                            <FriendMenuButton
                                                type="button"
                                                aria-label={`${friend.nickname} 메뉴`}
                                                onClick={() => setOpenFriendMenuId((prev) => (prev === friend.id ? null : friend.id))}
                                            >
                                                ···
                                            </FriendMenuButton>
                                            {openFriendMenuId === friend.id && (
                                                <FriendMenuPopup type="button" onClick={() => handleRequestDeleteFriend(friend)}>
                                                    삭제
                                                </FriendMenuPopup>
                                            )}
                                        </FriendMenuWrapper>
                                    </FriendRow>
                                ))}
                            </FriendListScroll>
                        </>
                    )}
                </ListPanel>
            </Sidebar>

            <MainArea>
                {selectedFriend ? (
                    <IdeaListArea>
                        <IdeaListHeader>
                            <IdeaListTitle>{selectedFriend.nickname}님의 아이디어</IdeaListTitle>
                            <FilterRow>
                                <Dropdown
                                    options={CATEGORY_OPTIONS}
                                    value={ideaCategory}
                                    onChange={setIdeaCategory}
                                    size="sm"
                                    placeholder="카테고리"
                                />
                                <Dropdown
                                    options={SORT_OPTIONS}
                                    value={ideaSortTouched ? ideaSort : ''}
                                    onChange={(value) => {
                                        setIdeaSort(value);
                                        setIdeaSortTouched(true);
                                    }}
                                    size="sm"
                                    placeholder="정렬"
                                />
                            </FilterRow>
                        </IdeaListHeader>

                        {isLoadingIdeas ? (
                            <Loading minHeight="480px" />
                        ) : ideasError ? (
                            <ErrorState title={ideasError} description="잠시 후 다시 시도해주세요" minHeight="480px" />
                        ) : friendIdeas.length > 0 ? (
                            <IdeaGrid>
                                {friendIdeas.map((idea) => (
                                    <IdeaCard key={idea.id} idea={idea} onClick={() => handleOpenIdea(idea.id)} hideVisibility />
                                ))}
                            </IdeaGrid>
                        ) : (
                            <EmptyResultText>공개된 아이디어가 없어요</EmptyResultText>
                        )}
                    </IdeaListArea>
                ) : (
                    <PlaceholderWrapper>
                        <PlaceholderText>친구의 아이디어가 궁금하다면 사이드바에서 친구를 선택해보세요!</PlaceholderText>
                        <RobotIcon src={recobotHappy} alt="" />
                    </PlaceholderWrapper>
                )}
            </MainArea>

            <IdeaDetailModal type="default" size="lg" isOpen={isLoadingIdea || !!openIdea || !!openIdeaError} onClose={handleCloseIdeaModal}>
                {isLoadingIdea && !openIdea && <Loading minHeight="240px" />}
                {openIdeaError && <ErrorState title={openIdeaError} minHeight="240px" />}
                {openIdea && (
                    <DetailWrapper>
                        <DetailHeaderRow>
                            <DetailMetaBox $hidden={isCommentDrawerOpen}>
                                <DetailMetaClip src={clipIcon} alt="" aria-hidden="true" />
                                <DetailMetaRow>
                                    <DetailMetaLabel>카테고리</DetailMetaLabel>
                                    <DetailMetaTagList>
                                        <Tag variant="category" usage="idea" category={openIdea.category as Category}>{openIdea.category}</Tag>
                                    </DetailMetaTagList>
                                </DetailMetaRow>
                                <DetailMetaRow>
                                    <DetailMetaLabel>해시태그</DetailMetaLabel>
                                    <DetailMetaTagList>
                                        {openIdea.tags?.map((tag) => (
                                            <Tag key={tag} variant="hashtag" usage="idea">{tag}</Tag>
                                        ))}
                                    </DetailMetaTagList>
                                </DetailMetaRow>
                            </DetailMetaBox>

                            <DetailHeader>
                                <DetailTitle>{openIdea.title}</DetailTitle>
                                <DetailDate>{openIdea.createdAt}</DetailDate>
                            </DetailHeader>
                        </DetailHeaderRow>

                        <DetailScroll>
                            <DetailContentBox>
                                <DetailSection>
                                    <DetailSectionTitle>아이디어 요약</DetailSectionTitle>
                                    <DetailSectionBody>{openIdea.brainstormContent || openIdea.summary}</DetailSectionBody>
                                </DetailSection>

                                {openIdea.techStack.length > 0 && (
                                    <DetailSection>
                                        <DetailSectionTitle>추천 기술 스택</DetailSectionTitle>
                                        <DetailTechList>
                                            {openIdea.techStack.map((tech) => (
                                                <li key={tech}>{tech}</li>
                                            ))}
                                        </DetailTechList>
                                    </DetailSection>
                                )}

                                {recommendedRepo && (
                                    <DetailSection>
                                        <DetailSectionTitle>추천 레포</DetailSectionTitle>
                                        <DetailRepoCard href={recommendedRepo.repoUrl} target="_blank" rel="noreferrer">
                                            <DetailRepoName>{recommendedRepo.repoName}</DetailRepoName>
                                            <DetailRepoDescription>{recommendedRepo.description}</DetailRepoDescription>
                                        </DetailRepoCard>
                                    </DetailSection>
                                )}
                            </DetailContentBox>
                        </DetailScroll>

                        <DetailFooter>
                            <DetailFooterButton type="button" onClick={handleToggleLike}>
                                <HeartIcon $active={openIdea.likedByMe} />{openIdea.likeCount}개
                            </DetailFooterButton>
                            <DetailFooterButton type="button" onClick={() => setIsCommentDrawerOpen(true)}>
                                <ReactionIcon src={commentIcon} alt="" />{openIdea.commentCount}개
                            </DetailFooterButton>
                        </DetailFooter>

                        <CommentDrawer $open={isCommentDrawerOpen} role="dialog" aria-label="댓글">
                            <CommentDrawerHeader>
                                <CommentDrawerHandle aria-hidden="true" />
                                <CommentDrawerTitleRow>
                                    <CommentDrawerTitle>댓글 {openIdea.commentCount}개</CommentDrawerTitle>
                                    <CommentDrawerCloseButton type="button" onClick={() => setIsCommentDrawerOpen(false)} aria-label="댓글창 닫기">
                                        <img src={closeIcon} alt="" />
                                    </CommentDrawerCloseButton>
                                </CommentDrawerTitleRow>
                            </CommentDrawerHeader>
                            <FriendCommentSection
                                key={`${openIdea.id}-${highlightCommentId ?? ''}`}
                                highlightCommentId={highlightCommentId}
                                onError={setFailedMessage}
                                ideaId={openIdea.id}
                                comments={openIdea.comments}
                                onCommentsChange={(comments, countDelta) =>
                                    setOpenIdea((prev) =>
                                        prev ? { ...prev, comments, commentCount: prev.commentCount + countDelta } : prev,
                                    )
                                }
                            />
                        </CommentDrawer>
                    </DetailWrapper>
                )}
            </IdeaDetailModal>

            <Modal
                type="confirm"
                isOpen={!!cancelTarget}
                onClose={() => setCancelTarget(null)}
                onConfirm={handleConfirmCancelRequest}
                message={cancelTarget ? `${cancelTarget.nickname}님에게 보낸 친구 요청을 취소하시겠어요?` : ''}
            />
            <Modal
                type="confirm"
                isOpen={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => handleConfirmDeleteFriend()}
                message={deleteTarget ? `${deleteTarget.nickname}님을 친구 목록에서 삭제할까요?` : ''}
            />
            <Modal
                type="confirm"
                isOpen={failedMessage !== null}
                onClose={() => setFailedMessage(null)}
                message={failedMessage ?? ''}
                cancelText="닫기"
            />
        </Wrapper>
    );
}

export default FriendsPage;

const Wrapper = styled.div`
    display: flex;
    gap: 72px;
    margin-left: calc(50% - 50vw + 80px);
    margin-right: calc(50% - 50vw + 80px);
    max-width: calc(100vw - 160px);

    @media (max-width: 1200px) {
        margin-left: calc(50% - 50vw + 48px);
        margin-right: calc(50% - 50vw + 48px);
        max-width: calc(100vw - 96px);
    }

    @media (max-width: 900px) {
        margin-left: calc(50% - 50vw + 24px);
        margin-right: calc(50% - 50vw + 24px);
        max-width: calc(100vw - 48px);
    }
`;

const Sidebar = styled.div`
    width: 234px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
`;

const SearchForm = styled.form`
    height: 35px;
    display: flex;
    align-items: center;
    border: 1.5px solid ${tokens.colors.border.primary};
    border-radius: ${tokens.radius.xs};
    background: white;

    &:focus-within {
        border-color: #979797;
    }
`;

const SearchInput = styled.input`
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    outline: none;
    background: transparent;
    padding: 0 12px;
    font-size: ${tokens.fontSize.md};

    &::placeholder {
        color: ${tokens.colors.text.placeholder};
        font-weight: ${tokens.fontWeight.light};
    }
`;

const SearchButton = styled.button`
    flex-shrink: 0;
    width: 32px;
    height: 100%;
    border: none;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    img {
        width: 16px;
        height: 16px;
    }
`;

const ListPanel = styled.div`
    border-radius: ${tokens.radius.xs};
    border: 1.5px solid ${tokens.colors.border.primary};
    padding: 24px 20px;
    min-height: 400px;
`;

/* 리스트 자체는 콘텐츠 높이만큼만 차지하고(짧을 때 하단에 빈 공간이 남지 않음),
   길어지면 뷰포트 기준으로 높이를 제한해서(px 고정이 아니라 vh 기반이라 반응형으로도 대응)
   내부에서만 스크롤되게 함 */
const FriendListScroll = styled.div`
    max-height: calc(100vh - 320px);
    overflow-y: auto;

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

const PanelHeaderRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
`;

const PanelTitle = styled.div`
    margin-left: 8px;
    font-size: ${tokens.fontSize.xl};
`;

const CloseButton = styled.button`
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;

    img {
        width: 18px;
        height: 18px;
    }
`;

const Divider = styled.div`
    height: 1px;
    background: ${tokens.colors.border.primary};
    margin: 24px 0 16px;
    transform: scaleY(0.75); /* 1px보다 살짝만 얇게 */
`;

const FriendRowMain = styled.button`
    flex: 1;
    display: flex;
    align-items: center;
    gap: 18px;
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;
    text-align: left;
`;

const FriendMenuWrapper = styled.div`
    position: relative;
    z-index: 1;
    flex-shrink: 0;
`;

const FriendMenuButton = styled.button`
    border: none;
    background: none;
    padding: 5px;
    font-size: 19px;
    letter-spacing: -1px;
    color: ${tokens.colors.text.extraLight};
    cursor: pointer;
`;

const FriendMenuPopup = styled.button`
    position: absolute;
    top: 50%;
    right: 100%;
    transform: translateY(-50%);
    margin-right: 6px;
    padding: 6px 14px;
    border: none;
    border-radius: 9999px;
    background: ${tokens.colors.button.light};
    box-shadow: 0px 1px 4px rgba(0, 0, 0, 0.15);
    font-size: ${tokens.fontSize.sm};
    white-space: nowrap;
    cursor: pointer;

    &:active {
        opacity: 0.6;
    }
`;

const FriendRow = styled.div<{ $active: boolean }>`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 0;
`;

const ResultRow = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
`;

const UserText = styled.div`
    flex: 1;
`;

const UserNickname = styled.div`
    font-size: ${tokens.fontSize.md};
`;

const StatusButton = styled.button`
    flex-shrink: 0;
    font-size: ${tokens.fontSize.xs};
    color: ${tokens.colors.text.primary};
    background: ${tokens.colors.background};
    padding: 4px 8px;
    border-radius: 9999px;
    border: 1px solid ${tokens.colors.border.primary};
    cursor: pointer;

    &:active {
        opacity: 0.6;
    }
`;

const EmptyResultText = styled.div`
    font-size: ${tokens.fontSize.md};
    color: ${tokens.colors.text.extraLight};
    text-align: center;
    margin-top: 24px;
`;

const MainArea = styled.div`
    flex: 1;
    min-height: 400px;
`;

const PlaceholderWrapper = styled.div`
    height: 400px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: ${tokens.colors.text.primary};
    font-size: ${tokens.fontSize.xl};
`;

const PlaceholderText = styled.p`
    font-weight: ${tokens.fontWeight.light};
`;

const RobotIcon = styled.img`
    width: 24px;
    height: 24px;
`;

const IdeaListArea = styled.div`
    max-width: 930px;
`;

const IdeaListHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;
`;

const IdeaListTitle = styled.h2`
    font-size: 18px;
    font-weight: ${tokens.fontWeight.regular};
`;

const FilterRow = styled.div`
    display: flex;
    gap: 8px;
`;

const IdeaGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(220px, 270px));
    justify-content: start;
    gap: 40px 60px;

    @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(220px, 270px)); }
    @media (max-width: 560px) { grid-template-columns: minmax(220px, 270px); }
`;

/* 메타박스가 모달 상단에 크게 걸쳐 보이도록 상단 패딩을 넉넉히 확보 (기본 lg 패딩 24px 대신) */
/* Modal은 기본적으로 overflow:hidden이라 메타박스/클립이 모달 상단 테두리 밖으로
   못 나감 — 이 모달 인스턴스에서만 overflow를 풀어서 Figma처럼 클립이 모달
   위쪽 경계 바깥으로 실제로 걸쳐 나가 보이게 함. 닫힌 댓글 서랍은 DetailWrapper의
   clip-path가 계속 감춰주므로 여기서 overflow를 풀어도 안전함 */
const IdeaDetailModal = styled(Modal)`
    overflow: visible !important;
    width: 620px !important;
    /* 좌우 패딩을 0으로 만들고, 그 대신 헤더/콘텐츠/푸터가 각자 패딩으로 여백을 챙기게 함 —
       그래야 댓글 서랍(DetailWrapper 기준 inset:0)이 모달 가로 폭 전체를 그대로 차지해서
       진짜로 모달 카드 끝까지 꽉 차 보임(음수 마진으로 패딩 밖까지 미는 방식은 실제로 위치가
       깨지는 버그가 있어서 이 방식으로 대체) */
    padding-left: 0 !important;
    padding-right: 0 !important;
`;

const DetailWrapper = styled.div`
    position: relative;
    height: 480px;
    display: flex;
    flex-direction: column;
    /* 위쪽만 클립하지 않음(메타박스 클립 아이콘이 Modal의 넉넉한 상단 패딩 영역까지 걸쳐 올라갈 수 있게) —
       아래/좌우는 그대로 잘라서 닫힌 댓글 서랍(핸들바 등)이 하단에 삐져나와 보이지 않게 함 */
    clip-path: inset(-90px 0 0 0);
`;

/* 제목/메타박스(위)와 좋아요·댓글(아래)은 스크롤 영향을 안 받는 고정 영역.
   이 영역 자체는 스크롤되지 않고, 안쪽 DetailContentBox(회색 테두리 박스)의 위치/크기가
   고정된 채로 그 박스 내부에서만 스크롤됨 */
const DetailScroll = styled.div`
    flex: 1;
    min-height: 0;
    padding: 0 44px;
    display: flex;
    flex-direction: column;
`;

const DetailHeaderRow = styled.div`
    flex-shrink: 0;
    padding: 4px 44px 0;

    /* float(DetailMetaBox) 높이를 감싸도록 하는 clearfix. overflow:hidden 대신 써서
       메타박스가 위쪽으로 살짝 걸쳐지는 음수 margin이 잘리지 않게 함 */
    &::after {
        content: '';
        display: table;
        clear: both;
    }
`;

const DetailHeader = styled.div`
    /* flex 대신 일반 인라인 흐름으로 둬서 제목이 길어지면 메타박스(float)를 자연스럽게 피해 줄바꿈되고,
       그 결과 남은 공간이 부족하면 날짜가 자동으로 다음 줄(제목 아래)로 내려가게 함 */
    /* DetailHeaderRow의 padding-top이 아니라 여기서 제목만 내려서, 이미 이 padding-top 기준으로
       위치가 맞춰진 float(메타박스/클립)는 그대로 두고 제목 위치만 조정함 */
    margin-top: 42px;
`;

const DetailTitle = styled.h2`
    display: inline;
    margin: 0;
    font-size: ${tokens.fontSize.title};
    font-weight: ${tokens.fontWeight.regular};
`;

const DetailDate = styled.span`
    display: inline-block;
    margin-left: 12px;
    font-size: ${tokens.fontSize.sm};
    color: ${tokens.colors.text.extraLight};
`;

const DetailMetaBox = styled.div<{ $hidden?: boolean }>`
    position: relative;
    float: right;
    margin: -30px 0 14px 16px;
    width: 180px;
    padding: 18px 15px 15px;
    background: ${tokens.colors.background};
    box-shadow: 0px 2px 2px rgba(0, 0, 0, 0.25);
    /* 댓글 서랍이 열리면 서랍이 못 덮는 위쪽 overhang 부분(클립 등)이 서랍 위로
       삐져나와 보이는 걸 막기 위해 숨김 */
    visibility: ${({ $hidden }) => ($hidden ? 'hidden' : 'visible')};
`;

const DetailMetaClip = styled.img`
    position: absolute;
    top: -28px;
    left: 50%;
    width: 44px;
    height: 40px;
    transform: translateX(-50%);
`;

const DetailMetaRow = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;

    & + & {
        margin-top: 14px;
    }
`;

const DetailMetaLabel = styled.span`
    font-size: 11px;
    color: ${tokens.colors.text.extraLight};
`;

const DetailMetaTagList = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    & > span {
        font-size: 11px;
    }
`;

const DetailContentBox = styled.div`
    flex: 1;
    min-height: 0;
    margin-top: 4px;
    padding: 26px;
    border: 1px solid ${tokens.colors.border.primary};
    border-radius: ${tokens.radius.sm};
    overflow-y: auto;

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

const DetailSection = styled.div`
    & + & {
        margin-top: 30px;
    }
`;

const DetailSectionTitle = styled.div`
    font-size: 15px;
    font-weight: ${tokens.fontWeight.semibold};
    margin-bottom: 8px;
`;

const DetailSectionBody = styled.p`
    font-size: 13px;
    color: ${tokens.colors.text.light};
    white-space: pre-wrap;
`;

const DetailTechList = styled.ul`
    padding-left: 18px;
    font-size: 13px;
    color: ${tokens.colors.text.light};
`;

const DetailRepoCard = styled.a`
    display: block;
    padding: 12px;
    border: 1px solid ${tokens.colors.border.primary};
    border-radius: 10px;
    text-decoration: none;
    color: inherit;
`;

const DetailRepoName = styled.div`
    font-size: 13px;
    font-weight: ${tokens.fontWeight.medium};
`;

const DetailRepoDescription = styled.div`
    margin-top: 4px;
    font-size: ${tokens.fontSize.sm};
    color: ${tokens.colors.text.light};
`;

const DetailFooter = styled.div`
    flex-shrink: 0;
    display: flex;
    gap: 20px;
    padding: 16px 44px 6px;
    font-size: ${tokens.fontSize.lg};
`;

const DetailFooterButton = styled.button`
    display: flex;
    align-items: center;
    gap: 6px;
    border: none;
    background: none;
    padding: 0;
    font-size: ${tokens.fontSize.lg};
    color: ${tokens.colors.text.light};
    cursor: pointer;
`;

const HeartIcon = styled.span<{ $active?: boolean }>`
    display: inline-block;
    flex-shrink: 0;
    width: 15px;
    height: 15px;
    background-color: ${({ $active }) => ($active ? '#ff5252' : tokens.colors.text.light)};
    -webkit-mask-image: url("${heartIcon}");
    mask-image: url("${heartIcon}");
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    -webkit-mask-size: contain;
    mask-size: contain;
`;

const ReactionIcon = styled.img`
    width: 15px;
    height: 15px;
`;

// ===== 댓글 슬라이드업 영역 =====

interface FriendCommentSectionProps {
    ideaId: string;
    comments: Comment[];
    highlightCommentId?: string;
    onCommentsChange: (comments: Comment[], countDelta: number) => void;
    onError: (message: string) => void;
}

function FriendCommentSection({ ideaId, comments, highlightCommentId, onCommentsChange, onError }: FriendCommentSectionProps) {
    const profile = useMyProfileStore((state) => state.profile);
    const isMine = (authorId?: number) =>
        profile !== null && authorId !== undefined && authorId === profile.memberId;
    const [newComment, setNewComment] = useState('');
    const [openReplyCommentId, setOpenReplyCommentId] = useState<string | null>(null);
    const [replyInput, setReplyInput] = useState('');
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);
    const [activeHighlightId, setActiveHighlightId] = useState(highlightCommentId);
    const isBusyRef = useRef(false);
    const commentRefs = useRef<Record<string, HTMLDivElement | null>>({});

    // 알림으로 들어온 경우 댓글창이 다 올라온 뒤 해당 댓글로 스크롤하고, 잠시 후 표시를 지움
    useEffect(() => {
        if (!highlightCommentId) return;
        const scrollTimer = setTimeout(() => {
            commentRefs.current[highlightCommentId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 350);
        const clearTimer = setTimeout(() => setActiveHighlightId(undefined), 2500);
        return () => {
            clearTimeout(scrollTimer);
            clearTimeout(clearTimer);
        };
    }, [highlightCommentId]);

    // 연타로 같은 요청이 여러 번 나가는 걸 막고, 실패하면 안내 모달을 띄움
    const runGuarded = async (action: () => Promise<void>, failMessage: string) => {
        if (isBusyRef.current) return;
        isBusyRef.current = true;
        try {
            await action();
        } catch (error) {
            onError(getApiErrorMessage(error, failMessage));
        } finally {
            isBusyRef.current = false;
        }
    };

    const handleSubmitComment = () => {
        const content = newComment.trim();
        if (!content) return;

        return runGuarded(async () => {
            const created = await createMockComment({ ideaId, content });
            onCommentsChange([...comments, created], 1);
            setNewComment('');
        }, '댓글 등록에 실패했어요.\n다시 시도해주세요');
    };

    const handleDeleteComment = (commentId: string) =>
        runGuarded(async () => {
            await deleteMockComment(commentId);
            // 댓글을 지우면 서버에서 그 아래 답글도 같이 안 보이게 됨
            const removed = comments.find((comment) => comment.id === commentId);
            onCommentsChange(
                comments.filter((comment) => comment.id !== commentId),
                -(1 + (removed?.replies.length ?? 0)),
            );
            setOpenMenuId(null);
        }, '댓글 삭제에 실패했어요.\n다시 시도해주세요');

    const handleSubmitReply = (commentId: string) => {
        const content = replyInput.trim();
        if (!content) return;

        return runGuarded(async () => {
            const created = await createMockReply({ ideaId, commentId, content });
            onCommentsChange(
                comments.map((comment) =>
                    comment.id === commentId
                        ? { ...comment, replies: [...comment.replies, created] }
                        : comment,
                ),
                1,
            );
            setReplyInput('');
            setOpenReplyCommentId(null);
        }, '답글 등록에 실패했어요.\n다시 시도해주세요');
    };

    const handleDeleteReply = (commentId: string, replyId: string) =>
        runGuarded(async () => {
            await deleteMockComment(replyId);
            onCommentsChange(
                comments.map((comment) =>
                    comment.id === commentId
                        ? { ...comment, replies: comment.replies.filter((reply) => reply.id !== replyId) }
                        : comment,
                ),
                -1,
            );
        }, '답글 삭제에 실패했어요.\n다시 시도해주세요');

    return (
        <>
            <CommentDrawerBody>
                {comments.length === 0 && <EmptyResultText>아직 댓글이 없어요</EmptyResultText>}
                {comments.map((comment) => (
                    <CommentItem
                        key={comment.id}
                        ref={(el) => {
                            commentRefs.current[comment.id] = el;
                        }}
                        $highlight={comment.id === activeHighlightId}
                    >
                        <Avatar size="xs" src={comment.authorProfileImageUrl} />
                        <CommentBody>
                            <CommentHeader>
                                <CommentAuthor>{comment.authorNickname}</CommentAuthor>
                                <CommentDate>{comment.createdAt}</CommentDate>
                            </CommentHeader>
                            <CommentContent>{comment.content}</CommentContent>
                            <CommentActions>
                                <Button
                                    variant="text"
                                    onClick={() =>
                                        setOpenReplyCommentId((prev) => (prev === comment.id ? null : comment.id))
                                    }
                                >
                                    답글달기
                                </Button>
                            </CommentActions>

                            {comment.replies.map((reply) => (
                                <ReplyItem
                                    key={reply.id}
                                    ref={(el) => {
                                        commentRefs.current[reply.id] = el;
                                    }}
                                    $highlight={reply.id === activeHighlightId}
                                >
                                    <Avatar size="xs" src={reply.authorProfileImageUrl} />
                                    <CommentBody>
                                        <CommentHeader>
                                            <CommentAuthor>{reply.authorNickname}</CommentAuthor>
                                            <CommentDate>{reply.createdAt}</CommentDate>
                                        </CommentHeader>
                                        <CommentContent>{reply.content}</CommentContent>
                                        {isMine(reply.authorId) && (
                                            <CommentActions>
                                                <Button
                                                    variant="text"
                                                    onClick={() => handleDeleteReply(comment.id, reply.id)}
                                                >
                                                    삭제
                                                </Button>
                                            </CommentActions>
                                        )}
                                    </CommentBody>
                                </ReplyItem>
                            ))}

                            {openReplyCommentId === comment.id && (
                                <ReplyInputRow>
                                    <Avatar size="xs" src={profile?.profileImageUrl ?? undefined} />
                                    <PillInput
                                        value={replyInput}
                                        onChange={(e) => setReplyInput(e.target.value)}
                                        placeholder="답글을 입력해주세요"
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSubmitReply(comment.id);
                                            }
                                        }}
                                    />
                                    <SendButton type="button" aria-label="답글 등록" onClick={() => handleSubmitReply(comment.id)}>
                                        <img src={sendArrowIcon} alt="" />
                                    </SendButton>
                                </ReplyInputRow>
                            )}
                        </CommentBody>
                        {isMine(comment.authorId) && (
                            <CommentMenuWrapper>
                                <CommentMenuButton
                                    type="button"
                                    aria-label="댓글 메뉴"
                                    onClick={() => setOpenMenuId((prev) => (prev === comment.id ? null : comment.id))}
                                >
                                    ···
                                </CommentMenuButton>
                                {openMenuId === comment.id && (
                                    <CommentMenuPopup type="button" onClick={() => handleDeleteComment(comment.id)}>
                                        삭제
                                    </CommentMenuPopup>
                                )}
                            </CommentMenuWrapper>
                        )}
                    </CommentItem>
                ))}
            </CommentDrawerBody>

            <CommentDrawerInputRow>
                <Avatar size="xs" src={profile?.profileImageUrl ?? undefined} />
                <PillInput
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="회원님의 생각을 남겨보세요"
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmitComment();
                        }
                    }}
                />
                <SendButton type="button" aria-label="댓글 등록" onClick={handleSubmitComment}>
                    <img src={sendArrowIcon} alt="" />
                </SendButton>
            </CommentDrawerInputRow>
        </>
    );
}

const CommentDrawer = styled.div<{ $open: boolean }>`
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: ${tokens.colors.background};
    border-top-left-radius: ${tokens.radius.lg};
    border-top-right-radius: ${tokens.radius.lg};
    box-shadow: ${({ $open }) => ($open ? '0px -4px 16px rgba(0, 0, 0, 0.12)' : 'none')};
    transform: translateY(${({ $open }) => ($open ? '0%' : '100%')});
    transition: transform 0.3s ease;
`;

const CommentDrawerHeader = styled.div`
    flex-shrink: 0;
    padding: 10px 20px 12px;
    border-bottom: 1px solid ${tokens.colors.border.primary};
`;

const CommentDrawerHandle = styled.div`
    width: 36px;
    height: 4px;
    margin: 0 auto 10px;
    border-radius: 9999px;
    background: ${tokens.colors.border.secondary};
`;

const CommentDrawerTitleRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
`;

const CommentDrawerTitle = styled.span`
    font-size: ${tokens.fontSize.lg};
    font-weight: ${tokens.fontWeight.medium};
`;

const CommentDrawerCloseButton = styled.button`
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;

    img {
        width: 16px;
        height: 16px;
    }
`;

const CommentDrawerBody = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 20px;
`;

const CommentDrawerInputRow = styled.div`
    flex-shrink: 0;
    padding: 12px 20px;
    border-top: 1px solid ${tokens.colors.border.primary};
    display: flex;
    gap: 10px;
    align-items: center;
`;

const CommentItem = styled.div<{ $highlight?: boolean }>`
    position: relative;
    display: flex;
    gap: 10px;
    border-radius: ${tokens.radius.xs};
    background-color: ${({ $highlight }) => ($highlight ? '#FFF6D9' : 'transparent')};
    transition: background-color 1s ease;
`;

const CommentBody = styled.div`
    flex: 1;
`;

const CommentHeader = styled.div`
    display: flex;
    align-items: baseline;
    gap: 8px;
`;

const CommentAuthor = styled.span`
    font-size: ${tokens.fontSize.md};
    font-weight: ${tokens.fontWeight.medium};
`;

const CommentDate = styled.span`
    font-size: ${tokens.fontSize.sm};
    color: ${tokens.colors.text.extraLight};
`;

const CommentContent = styled.p`
    margin-top: 4px;
    font-size: ${tokens.fontSize.md};
`;

const CommentActions = styled.div`
    display: flex;
    gap: 12px;
    margin-top: 6px;
`;

const ReplyItem = styled.div<{ $highlight?: boolean }>`
    display: flex;
    gap: 10px;
    margin-top: 12px;
    margin-left: 20px;
    border-radius: ${tokens.radius.xs};
    background-color: ${({ $highlight }) => ($highlight ? '#FFF6D9' : 'transparent')};
    transition: background-color 1s ease;
`;

const ReplyInputRow = styled.div`
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 10px;
    margin-left: 20px;
`;

const PillInput = styled.input`
    flex: 1;
    height: 38px;
    padding: 0 14px;
    border: 1px solid ${tokens.colors.border.secondary};
    border-radius: 9999px;
    background: transparent;
    font-size: ${tokens.fontSize.md};

    &::placeholder {
        color: ${tokens.colors.text.placeholder};
    }

    &:focus {
        outline: none;
    }
`;

const SendButton = styled.button`
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: none;
    background: ${tokens.colors.button.light};
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    img {
        width: 12px;
        height: 12px;
        transform: rotate(-90deg);
    }

    &:active {
        opacity: 0.6;
    }
`;

const CommentMenuWrapper = styled.div`
    position: relative;
    flex-shrink: 0;
`;

const CommentMenuButton = styled.button`
    border: none;
    background: none;
    padding: 4px;
    font-size: ${tokens.fontSize.lg};
    letter-spacing: -1px;
    color: ${tokens.colors.text.extraLight};
    cursor: pointer;
`;

const CommentMenuPopup = styled.button`
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 4px;
    padding: 6px 14px;
    border: none;
    border-radius: 9999px;
    background: ${tokens.colors.button.light};
    box-shadow: 0px 1px 4px rgba(0, 0, 0, 0.15);
    font-size: ${tokens.fontSize.sm};
    white-space: nowrap;
    cursor: pointer;

    &:active {
        opacity: 0.6;
    }
`;
