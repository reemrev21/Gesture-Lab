import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // 언어마다 루트 레이아웃이 따로 있어서(ko/layout.tsx, en/layout.tsx) 어느 경로에도 맞지 않는 404 는 app/global-not-found.tsx 가 받는다
    globalNotFound: true,
  },
  redirects() {
    return [
      // 첫 화면은 영어로 연다. 기본 언어를 바꿀 수 있게 임시(307)로 둔다
      { source: "/", destination: "/en", permanent: false },
      // 언어 접두사가 생기기 전의 한국어 실험 주소. 이미 공유된 링크가 한국어 페이지로 이어지게 한다
      { source: "/lab/:path*", destination: "/ko/lab/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
