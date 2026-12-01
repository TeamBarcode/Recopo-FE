import { apiClient } from './client';

// ===== 좋아요 / 취소 / 상태 조회 =====
export interface IdeaLikeResponse {
  ideaId: number;
  liked: boolean;
  likeCount: number;
}

export const postIdeaLike = async (ideaId: number): Promise<IdeaLikeResponse> => {
  const { data } = await apiClient.post<IdeaLikeResponse>(`/api/ideas/${ideaId}/likes`);
  return data;
};

export const deleteIdeaLike = async (ideaId: number): Promise<IdeaLikeResponse> => {
  const { data } = await apiClient.delete<IdeaLikeResponse>(`/api/ideas/${ideaId}/likes`);
  return data;
};

export const getIdeaLikeStatus = async (ideaId: number): Promise<IdeaLikeResponse> => {
  const { data } = await apiClient.get<IdeaLikeResponse>(`/api/ideas/${ideaId}/likes`);
  return data;
};

// ===== 댓글 목록 =====
// 서버는 댓글과 답글을 parentCommentId가 섞인 한 줄짜리 배열로 내려줘서, 여기서 댓글 아래에 답글을 묶음
export interface CommentResponse {
  commentId: number;
  memberId: number;
  nickname: string;
  profileImageUrl: string | null;
  content: string;
  createdAt: string;
  updatedAt: string | null;
  parentCommentId?: number | null;
}

export interface Comment extends CommentResponse {
  replies: CommentResponse[];
}

export const getIdeaComments = async (ideaId: number): Promise<Comment[]> => {
  const { data } = await apiClient.get<CommentResponse[]>(`/api/ideas/${ideaId}/comments`);

  return data
    .filter((comment) => !comment.parentCommentId)
    .map((comment) => ({
      ...comment,
      replies: data.filter((reply) => reply.parentCommentId === comment.commentId),
    }));
};

// ===== 댓글 / 답글 작성 =====
// 답글은 parentCommentId를 같이 보냄 (답글의 답글은 서버가 막음)
export interface CreateCommentRequest {
  content: string;
  parentCommentId?: number;
}

export const postIdeaComment = async (
  ideaId: number,
  request: CreateCommentRequest,
): Promise<CommentResponse> => {
  const { data } = await apiClient.post<CommentResponse>(`/api/ideas/${ideaId}/comments`, request);
  return data;
};

// ===== 댓글 / 답글 삭제 (204) =====
export const deleteComment = async (commentId: number): Promise<void> => {
  await apiClient.delete(`/api/comments/${commentId}`);
};
