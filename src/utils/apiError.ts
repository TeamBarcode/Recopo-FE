import axios from 'axios';

// 서버가 알려준 안내 문구(예: "이미 친구인 회원입니다.")가 있으면 그대로 쓰고, 서버 오류나 네트워크 문제면 기본 문구를 씀
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error) && error.response && error.response.status < 500) {
    return (error.response.data as { message?: string } | undefined)?.message ?? fallback;
  }
  return fallback;
};
