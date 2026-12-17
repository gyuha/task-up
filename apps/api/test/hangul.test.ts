import { describe, expect, it } from 'vitest';
import { matchesText } from '../src/hangul.js';

describe('자소 검색', () => {
  it('초성만으로 찾는다', () => {
    expect(matchesText('스마트 스토어 설정', 'ㅅㅁㅌ')).toBe(true);
    expect(matchesText('스마트 스토어 설정', 'ㅅㅁㅌㅅㅌㅇ')).toBe(true);
    expect(matchesText('스마트 스토어 설정', 'ㅅㅅㅈ')).toBe(false);
  });
  it('치는 중인 글자도 앞부분이 맞으면 찾는다', () => {
    expect(matchesText('스마트 스토어', '스ㅁ')).toBe(true);
    expect(matchesText('스마트 스토어', '스마ㅌ')).toBe(true);
    expect(matchesText('학교 가기', '하')).toBe(true);
    expect(matchesText('학교 가기', '하ㄱ')).toBe(true);
    expect(matchesText('결제 오류', '과')).toBe(false);
  });
  it('겹모음과 겹받침을 풀어 맞춘다', () => {
    expect(matchesText('화면 설정', 'ㅗㅏ')).toBe(true);
    expect(matchesText('닭 요리', '달ㄱ')).toBe(true);
  });
  it('일반 부분 일치와 대소문자 무시, 빈 검색어는 그대로다', () => {
    expect(matchesText('Fix Login', 'login')).toBe(true);
    expect(matchesText('결제 오류', '제 오')).toBe(true);
    expect(matchesText('결제 오류', '')).toBe(true);
    expect(matchesText('결제 오류', 'xyz')).toBe(false);
  });
});
