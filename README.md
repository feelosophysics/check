# AI 커밋·PR 도우미(B3-2), 같이 짚어볼 점

둘 다 `git status`·`git diff`를 읽어 AI API로 커밋 메시지와 PR 초안을 만드는 Python CLI다. 기능 목록은 거의 같으므로, **AI에게 무엇을 보여 주고, 돌아온 글을 어디까지 믿는가**를 중심으로 비교했다.

비교 기준: 2026-11-04의 [segretoo/codyssey-b3-2 (`b21dcb0`)](https://github.com/segretoo/codyssey-b3-2/tree/b21dcb022423bf84709aa1f64ae4153ad492ef69) · [feelosophysics/codsaid Basic b3-2 (`940bd79`)](https://github.com/feelosophysics/codsaid/tree/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2).

확인 방법: 내 코드는 임시 Git 저장소와 가짜 API 응답으로 직접 돌려 봤다. **친구 코드는 실행하지 않고 읽어서 판단**했으므로, 친구 쪽 동작은 리뷰 때 같이 돌려 확인하면 좋겠다. 실제 모델의 문장 품질과 비용은 어느 쪽도 비교하지 않았다.

## 먼저 보는 차이

| 관점 | 친구 구현 | 내 구현 |
| --- | --- | --- |
| 도구가 하는 일 | 초안 출력까지 | 커밋은 `git add .`와 `git commit`까지 묻고 실행, PR은 초안 출력 |
| AI API | OpenAI 호환·Anthropic, `--base-url` | Gemini·Gemma REST |
| 설치 | 표준 라이브러리만 사용, 설치 없음 | `python-dotenv`·`PyYAML` + `setup.sh` |
| 프롬프트 구조 | system/user 분리, `<git_diff>` 태그, 지시문 무시·추측 금지 규칙 | 한 문자열에 요구사항과 diff를 함께 넣음 |
| 응답 처리 | 코드펜스·머리말 제거, 길이 자르기, PR 섹션 재조립 | 받은 글을 그대로 출력 |
| 전송 전 확인 | `--dry-run`(호출 0회), 호출 횟수 로그 | 없음 |
| safe-mode 끔 상태 | 민감 패턴 수 경고, 60,000자 상한 | 경고·상한 없음 |
| 컨벤션 | `--convention FILE` 자유 텍스트(2,000자까지) | 실행 위치의 `ai-gitgen.yml` 자동 로드 |
| 테스트 | `unittest` 72개, 가짜 API 서버 | 없음 |
| README 증빙 | 스크린샷 55장, 401·403 실패 화면, 두 저장소의 PR 기록 | 텍스트 출력, temperature 0·1 및 `max-tokens 50` 비교 |

친구 구현에서는 **입력과 출력을 코드로 통제한 구조**와 **테스트·증빙**이 돋보인다. 내 구현에서는 **승인을 거쳐 실제 커밋까지 이어지는 흐름**과 **파라미터를 바꿔 결과를 비교한 기록**을 볼 수 있다.

## 1. AI가 설명한 변경과 실제로 커밋될 변경이 같은가?

커밋 메시지는 **커밋될 내용**, 즉 staged diff를 설명해야 한다. 두 도구 모두 이 경계에 빈틈이 있다.

| 상황 | 친구(읽기 기준) | 나(실행 확인) |
| --- | --- | --- |
| A는 stage, B는 수정만 한 뒤 `commit` | 기본값은 [A와 B를 합쳐 전송](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/gitcollect.py#L73-L81). 메시지가 커밋되지 않을 B까지 설명할 수 있다. `--staged`를 쓰면 A만 보낸다 | stage 여부를 물어본 뒤 답에 맞는 범위를 보낸다 |
| 같은 상황에서 `pr` | 합쳐서 전송 | [unstaged가 있으면 그것만](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/git_helper.py#L31-L40) 보내 A가 초안에서 빠진다 |
| 하위 폴더에서 `commit` 후 전체 stage에 `y` | 범위 문제 없음(`.git` 없다는 경고만) | [`git add .`](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/git_helper.py#L93)는 그 폴더만 stage하는데, AI에는 stage되지 않은 **바깥 파일의 diff**가 간다. 메시지와 커밋 내용이 어긋난다 |
| `--staged`인데 unstaged만 있음 | status는 차 있고 diff만 비어 [API를 그대로 호출](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/main.py#L195-L202)한다. 경고와 프롬프트는 "새 파일만 있음"이라고 말한다 | 해당 옵션 없음 |
| 새 파일만 있음 | 경고 후 파일 목록만으로 호출, `git add -N` 안내 | `commit`은 stage하면 정상. `pr`은 경고 없이 빈 diff로 호출 |
| 모두 커밋한 뒤 `pr` | 변경 없음으로 종료 | 변경 없음으로 종료 |

마지막 줄은 미션이 Git 연동을 status·diff로 제한한 결과이기도 하다. 그래도 **PR은 보통 커밋이 끝난 뒤에 쓴다.** 친구의 PR #1 초안도 커밋 전 변경을 기준으로 만들어졌다.

**이야기할 질문:** `commit`의 기본값은 staged여야 할까, 합친 값이어야 할까? 전송 범위를 로그에 어떻게 보여 주면 착각이 줄까? 제약이 풀린다면 PR의 입력은 `git diff main...HEAD`여야 할까?

## 2. 형식을 맞추는 일과 내용을 믿는 일

미션은 생성 결과의 길이·형식 규칙을 검증 후 재생성하거나 후처리하도록 요구한다. 친구는 후처리를 택했고, **내 코드에는 이 단계가 없다.** 내 쪽에서 가장 먼저 고칠 빈틈이다. 가짜 응답으로 확인한 결과는 이렇다.

- **실패 문구가 커밋된다.** 후보가 없는 응답이면 클라이언트가 [`API 호출 실패 (응답 텍스트 없음)`을 문자열로 반환](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/gemini_client.py#L92-L94)하고, 화면에는 `[DONE]`이 뜬다. 승인하면 이 문구가 그대로 커밋 메시지가 된다.
- **코드펜스와 잘린 글도 그대로 간다.** `` ``` ``로 감싼 응답은 펜스째 커밋되고, 토큰 한도로 잘린 `feat: 로그`도 정상으로 처리된다.
- **승인이 `y/n`뿐이다.** 수정할 길이 없으니, 고치려면 거절하고 직접 복사해야 한다.

친구의 [`postprocess.py`](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/postprocess.py)는 이런 문제의 상당수를 막는다. 보정한 내용을 `[WARN]`으로 알려 주는 점도 좋다. 다만 후처리가 어디까지 맞춰 주는지는 같이 볼 만하다.

- **머리말이 제목이 될 수 있다.** `제목:`·`Title:` 형태만 지우고 [첫 줄을 제목으로 삼으므로](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/postprocess.py#L54-L56), `다음은 커밋 메시지입니다:`로 시작하면 이 문장이 제목이 된다. `type(scope):` 형식인지는 확인하지 않는다.
- **섹션 헤더가 없으면 본문이 사라진다.** 첫 헤더 전까지의 줄은 [어느 칸에도 담기지 않아](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/postprocess.py#L96-L103), AI가 헤더 없이 쓰면 내용이 안내 문구로 바뀐다.
- **불릿이 하나라도 있으면 나머지 줄은 그대로 둔다.** README 예시의 `ai_client.py, main.py, tests/test_ai_client.py` 줄이 이렇게 남았다. 프롬프트의 "파일 1~3개 언급"이 낳은 줄로 보이며, 친구도 B3-1 적용 기록에서 이 줄을 문제로 짚었다.
- `validate_commit`·`validate_pr`은 있지만 `main.py`에서는 호출하지 않는다. 후처리 결과를 검사하는 데 쓰면 어떨까?

**둘 다 못 푸는 문제도 있다.** 친구 프롬프트는 "[diff에 없는 내용은 추측하지 말라](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/prompts.py#L10)"면서 Why 섹션을 필수로 요구한다. 그런데 변경 이유는 대개 diff에 없다. 두 도구 모두 사용자에게 이유를 입력받지 않으니, Why는 What을 바꿔 말한 문장이 되기 쉽다.

친구의 가장 좋은 기록은 "AI 초안 → 최종 PR" 부분이다. 초안의 `python -m unittest`가 실제로는 테스트를 0개 실행한다는 것을 **직접 돌려 보고** 고쳤다. 내 기록의 수정 이유는 주로 문체, 누락 보강, 실행 경로 구체화여서, 무엇을 믿으면 안 되는지는 친구 기록이 더 잘 보여 준다.

**어디까지 자동으로 실행할까?** 미션의 목표는 초안 출력까지이고 친구는 거기서 멈췄다. 나는 두 번 묻고 커밋까지 실행한다. 복사하는 수고는 줄지만, 위 버그처럼 도구의 실패가 저장소 이력에 남을 수 있고 책임 범위도 넓어진다.

**이야기할 질문:** 재생성과 후처리 중 무엇이 코드로 고칠 수 있는 문제일까? 커밋까지 실행한다면 그 전에 최소 무엇을 검사해야 할까? `--why "이유"` 같은 입력을 받으면 PR 초안이 얼마나 나아질까?

## 3. safe-mode는 무엇을 가리는가?

| 입력 | 친구(읽기 기준) | 나(실행 확인) |
| --- | --- | --- |
| Google 키 `AIza…` | 가림 | **안 가림** |
| `sk-proj-…` | 가림 | 안 가림(하이픈에서 패턴이 끊김) |
| `api_key = "…"` | 가림 | 안 가림 |
| `PASSWORD=값` (`.env` 형식) | 가림(8자 이상) | 안 가림 |
| `password: 값` (따옴표 없는 YAML) | 안 가림 | 안 가림 |
| `password = "abc12"` | 안 가림(6자 미만) | `ab***`로 앞 2글자를 남김 |
| 비밀키 블록 | 가림 | 안 가림 |
| 전화번호 | 가림 | 안 가림 |
| IPv4 | 안 가림 | 가림(`version = "1.2.3.4"`도 함께 가림) |
| 이메일 | 가림 | 가림 |

**내 쪽의 가장 큰 구멍은 첫 줄이다.** Gemini를 쓰는 도구인데 [`sk-`만 키로 본다](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/safe_mode.py#L48). 또 앞 2글자를 남기는 방식은 짧은 값이면 40%를 드러낸다.

친구는 설계가 더 촘촘하다. [`.env`·`*.pem` 등은 본문을 아예 보내지 않고](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/safety.py#L125-L132), [마스킹한 뒤에 줄 수를 자르며](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/safety.py#L136-L137), API 오류 본문까지 가린다. 나는 [자른 뒤 마스킹](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/safe_mode.py#L39-L43)한다. 지금은 여러 줄 패턴이 없어 결과가 같지만, 비밀키 규칙을 넣으면 순서가 중요해진다.

같이 볼 점도 있다.

- **기본값이 꺼짐이다.** 둘 다 켜야 동작한다. 친구는 민감 패턴을 발견하면 경고하지만 그대로 보낸다. 패턴을 **이미 찾았는데** 보내는 쪽을 기본으로 두는 게 맞을까?
- **status는 어느 쪽도 가리지 않는다.** diff를 가려도 파일 이름은 그대로 전송된다.
- **패턴 목록의 한계.** 친구의 민감 파일 규칙에는 `prod.env`, `secrets.yml`이 해당하지 않는다. 정규식은 어디까지 늘려도 완전할 수 없으니, 친구 README가 한계를 적어 둔 것이 정직하다.
- **`<git_diff>` 태그의 경계.** diff 내용을 이스케이프하지 않아, 변경 안에 `</git_diff>`가 있으면 태그가 일찍 닫힌다. 그래도 나처럼 경계가 아예 없는 것보다는 낫다. 어느 정도까지 막아야 할까?

**이야기할 질문:** 민감 패턴을 발견하면 경고만 할까, 멈추고 물어볼까? 줄 수 제한은 보안 기능일까, 비용 기능일까? 잘린 diff로 쓴 요약을 믿어도 될까?

## 4. 로그와 문서가 실제 동작을 그대로 말하는가?

**친구.** `gpt-5`·`o` 계열이면 [`max_completion_tokens`를 `max_tokens + 1500`으로 보낸다](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/ai_client.py#L104-L108). 실제 파라미터 제약을 겪고 해결한 좋은 사례다. 다만 [로그에는 `max_tokens=600`으로 표시되고](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/main.py#L216-L217) 실제 요청은 2,100이다. README의 "응답은 `--max-tokens`가 상한"이라는 문장도 이 모델에는 맞지 않는다. `--temperature`도 로그에 "모델 기본값"으로 표시될 뿐 무시된다는 경고는 없다.

**나.** 문서와 코드의 차이가 더 기본적이다.

- [README](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/README.md#L157-L158)의 기본값은 temperature `0.7`, max-tokens `1000`인데 [코드](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/main.py#L100-L101)는 `0.3`, `2000`이다.
- [코드가 읽는 파일은 `ai-gitgen.yml`](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/config.py#L11)인데 README와 로그는 `.ai-gitgen.yml`이라고 말한다.
- [Windows에서 한글 diff를 읽으면 멈춘다.](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/git_helper.py#L31) `encoding`을 지정하지 않아 cp949로 읽다가 실패하고 `AttributeError`로 종료됐다. 친구는 `encoding="utf-8"`을 지정해 이 문제를 피했다.
- API 호출에 timeout이 없고, 호출 횟수 로그도 없다.

**내 쪽이 나은 점도 있다.** 복사한 안내문처럼 키에 한글이 들어간 경우를 내 코드는 [오류 문구로 안내](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/gemini_client.py#L135-L137)한다. 친구 코드는 [`_post`의 예외 목록](https://github.com/segretoo/codyssey-b3-2/blob/b21dcb022423bf84709aa1f64ae4153ad492ef69/ai_client.py#L121-L131)에 `UnicodeEncodeError`가 없어 traceback이 그대로 나올 것 같다. 또 temperature와 `max-tokens`를 실제로 바꾼 결과를 나란히 남겨, 파라미터의 영향은 내 README에서 더 바로 보인다. 친구 README는 원리를 잘 설명하지만 옵션이 반영되는 화면까지만 보여 준다. 다만 내 `validate_api_key`는 [`isalnum()`](https://github.com/feelosophysics/codsaid/blob/940bd797d6eb03941189955a5ceb5c7717ae370e/01_Basic/b3-2/gitgen/gemini_client.py#L22)이 한글도 참으로 보는 바람에 `여러분의키`를 통과시키고, `abc!def`도 통과시켜 검증 함수로는 제 역할을 못 한다.

**왜 이런 차이가 남았을까?** 내 버그 대부분은 임시 저장소를 만들어 호출해 보자 바로 드러났다. 친구의 테스트 72개는 키와 네트워크 없이 돌아가므로, 나도 이런 안전망이 있었다면 같은 버그를 미리 잡았을 것이다. 반대로 친구의 README 약 500줄과 스크린샷 55장은 증빙으로는 강하지만, 평가자가 핵심을 찾기에는 길다.

**이야기할 질문:** 로그는 사용자가 넘긴 값과 실제로 보낸 값 중 무엇을 보여 줘야 할까? 이 규모의 CLI에서 꼭 필요한 테스트 다섯 개만 고른다면? 표준 라이브러리만 쓰는 것과 YAML·`.env`의 편의 중 어느 쪽이 이 미션에 맞을까? README에서 5분 안에 보여 줘야 할 것은 무엇일까?

## 함께 해보면 좋은 작은 개선

- **내 코드:** API 실패를 문자열 대신 오류로 처리하고, 출력 후처리와 호출 횟수 로그 추가하기(미션 요건에 가까운 항목). `git add -A`로 저장소 전체를 stage하고 `--cached`만 전송하기. `pr`이 staged와 unstaged를 모두 읽게 하기. `subprocess`에 `encoding="utf-8"`, API 호출에 timeout 넣기. `AIza` 등 키 패턴을 넓히고 앞 2글자 노출 없애기. README 기본값과 파일명 맞추기. `git` 동작 테스트부터 쓰기.
- **친구 코드:** `commit`의 기본 범위 다시 보기. `--staged`로 비었을 때 호출하지 않고 종료하기. 로그에 실제 토큰 상한 표시하기. 커밋 제목 형식 검사와 `validate_*` 연결하기. 헤더 없는 PR 응답의 원문 보존하기. `UnicodeEncodeError` 처리하기. `--max-files 0`이 조용히 기본값으로 바뀌는 점 안내하기.
- **둘 다:** status까지 마스킹하기. 응답의 종료 이유를 확인해 잘린 응답을 알리기. 변경 이유 입력받기.

## 리뷰 때 같이 돌려 보기

API 호출 없이 5분이면 확인할 수 있다. 위의 친구 쪽 항목은 읽고 판단한 것이니, 결과가 다르면 친구 코드가 맞다.

1. 파일 하나만 stage하고 다른 파일을 수정한 뒤 `commit --dry-run`과 `commit --staged --dry-run`을 비교한다.
2. 수정만 하고 stage하지 않은 상태에서 `commit --staged --dry-run`을 실행한다.
3. `password: hunter2hunter2`와 `password = "abc12"`를 넣고 `--safe-mode --dry-run`으로 확인한다.
4. `AI_API_KEY="여러분의_키"`로 실행해 어떤 오류가 나는지 본다. 인코딩 단계에서 실패할 것으로 보아 요청은 나가지 않을 듯하지만, 혹시 모르니 `--base-url http://127.0.0.1:1/v1`을 함께 준다.
5. `normalize_commit("다음은 커밋 메시지입니다:\n\nfeat: 로그인 추가")`의 결과를 보고, 어떤 테스트를 추가할지 이야기한다.
