<!-- auto-retro: fg-loop -->
# 2026-12-17 — 일정 계열 뷰와 레이아웃 검증

## Plan vs actual
- What went as planned: 4개 뷰와 실측 대조
- Divergences: 드래그 종료 직후 한 프레임 되돌아감, 스크린샷을 봐야 드러난 월 표시 누락

## Learnings
- Do differently next time: 드래그 상태는 저장값이 화면에 도착한 뒤 해제한다. 좌표 검사는 요소의 누락을 잡지 못하므로 스크린샷 확인을 함께 한다.

## Doc updates
- 미검토 (자동 회고)
