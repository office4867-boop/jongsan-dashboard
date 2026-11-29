# 종산 매매 보드 — GitHub Pages 저장본

로컬 보드(`jongsan_dashboard.py`, http://127.0.0.1:8766)를 정적 자료로 내보낸 공개판입니다.
`site/`에는 화면 파일과 후보군·일봉·매매일지 JSON만 있으며, 가격 DB·`.env`·키움 정보·5분봉 원자료는 넣지 않습니다.

- 공개 주소: <https://office4867-boop.github.io/jongsan-dashboard/>
- 저장소: <https://github.com/office4867-boop/jongsan-dashboard>

## 평소 업데이트

`jongsan` 폴더의 `종산대시보드_공개업데이트.bat`를 실행하면 내보내기 → 커밋 → 푸시를 차례로 합니다.
푸시하면 Actions의 `Deploy jongsan dashboard`가 1~2분 안에 주소를 갱신합니다.

## 공개판에서 빠지는 기능

- 자료 새로고침(서버 계산), 5분봉, 3년·5년·직접 입력 기간
- 매매일지는 내보낼 때의 후보군 종목만, 최근 1년(1·3·6개월은 화면에서 잘라 보기)
- 기준일은 최근 10개(`--days`로 조정)

## 공개 주의

주소를 아는 사람은 누구나 볼 수 있고 JSON을 직접 내려받을 수 있습니다. 개인 매매·보유 기록은 넣지 않습니다.
