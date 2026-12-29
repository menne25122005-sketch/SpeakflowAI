import type {
  CreateDiscussionReplyRequest,
  CreateDiscussionThreadRequest,
  DiscussionBoardResponse,
  DiscussionReplyItem,
  DiscussionThreadItem,
  UpdateDiscussionReplyRequest,
  UpdateDiscussionThreadRequest,
} from "@/types";
import { apiClient } from "./apiClient";

export const discussionService = {
  getLessonDiscussion(lessonId: number): Promise<DiscussionBoardResponse> {
    return apiClient.get<DiscussionBoardResponse>(
      `/api/v1/discussions/lessons/${lessonId}`,
    );
  },

  getQuizDiscussion(quizId: number): Promise<DiscussionBoardResponse> {
    return apiClient.get<DiscussionBoardResponse>(
      `/api/v1/discussions/quizzes/${quizId}`,
    );
  },

  createThread(payload: CreateDiscussionThreadRequest): Promise<DiscussionThreadItem> {
    return apiClient.post<DiscussionThreadItem>(
      "/api/v1/discussions/threads",
      payload,
    );
  },

  updateThread(
    threadId: string,
    payload: UpdateDiscussionThreadRequest,
  ): Promise<DiscussionThreadItem> {
    return apiClient.put<DiscussionThreadItem>(
      `/api/v1/discussions/threads/${encodeURIComponent(threadId)}`,
      payload,
    );
  },

  deleteThread(threadId: string): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(
      `/api/v1/discussions/threads/${encodeURIComponent(threadId)}`,
    );
  },

  createReply(
    threadId: string,
    payload: CreateDiscussionReplyRequest,
  ): Promise<DiscussionReplyItem> {
    return apiClient.post<DiscussionReplyItem>(
      `/api/v1/discussions/threads/${encodeURIComponent(threadId)}/replies`,
      payload,
    );
  },

  updateReply(
    threadId: string,
    replyId: string,
    payload: UpdateDiscussionReplyRequest,
  ): Promise<DiscussionReplyItem> {
    return apiClient.put<DiscussionReplyItem>(
      `/api/v1/discussions/threads/${encodeURIComponent(threadId)}/replies/${encodeURIComponent(replyId)}`,
      payload,
    );
  },

  deleteReply(threadId: string, replyId: string): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(
      `/api/v1/discussions/threads/${encodeURIComponent(threadId)}/replies/${encodeURIComponent(replyId)}`,
    );
  },
};
