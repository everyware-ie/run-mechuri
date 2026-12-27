import {
  addMonths, agoText, archiveItems, archiveRows, boardStatus, calendarDays, cardText, defaultName, deletedText, directionJosa, earliestEnd, inviteMessage, inviteStatus, isMyTurn,
  koreaToday, leftText, mergeFirstPage, nameList, periodOn, periodText, quickOf, revealed, runDay, seatText, sortOngoing, splitByToday, statusText, thisMonth, thisWeek, untilText, withStart,
  type BoardSummary,
} from './runaries';
import type { SavedResult } from './results-store';

// 2026-12-26은 토요일이다
const TODAY = '2026-12-26';
const board = (id: string, over: Partial<BoardSummary> = {}): BoardSummary => ({
  id, name: '한강 러너들', startDate: '2026-12-20', endDate: '2026-12-31', closesAt: '', closed: false, filled: 2, members: 3, mine: true, thumbs: [], ...over,
});
const video = (id: string, runDate: string) => ({ id, runDate }) as SavedResult;

describe('기간 (FRD §2)', () => {
  it('한국 날짜로 오늘을 정한다', () => {
    expect(koreaToday(Date.parse('2026-12-25T15:00:00Z'))).toBe('2026-12-26');
    expect(koreaToday(Date.parse('2026-12-25T14:59:59Z'))).toBe('2026-12-25');
  });
  it('러닝한 날은 오늘과 어제, 그 전 닷새는 요일, 더 오래되면 날짜로 쓴다', () => {
    const at = (day: string) => agoText(`${day}T12:00:00+09:00`, TODAY);
    expect(['2026-12-26', '2026-12-25', '2026-12-24', '2026-12-20', '2026-12-19'].map(at))
      .toEqual(['오늘', '어제', '목요일', '일요일', '12월 19일']);
    // 한국 날짜로 본다
    expect(agoText('2026-12-25T15:10:00Z', TODAY)).toBe('오늘');
  });
  it('이번 주는 일요일부터 토요일, 이번 달은 1일부터 말일이다', () => {
    expect(thisWeek(TODAY)).toEqual({ startDate: '2026-12-20', endDate: '2026-12-26' });
    expect(thisWeek('2026-12-27')).toEqual({ startDate: '2026-12-27', endDate: '2027-01-02' });
    expect(thisMonth('2027-02-10')).toEqual({ startDate: '2027-02-01', endDate: '2027-02-28' });
  });
  it('직접 고른 날짜가 이번 주나 이번 달과 같으면 그 버튼이 선택된다', () => {
    expect(quickOf({ startDate: '2026-12-20', endDate: '2026-12-26' }, TODAY)).toBe('week');
    expect(quickOf({ startDate: '2026-12-01', endDate: '2026-12-31' }, TODAY)).toBe('month');
    expect(quickOf({ startDate: '2026-12-02', endDate: '2026-12-31' }, TODAY)).toBeNull();
  });
  it('시작하는 날을 끝나는 날보다 뒤로 고르면 끝나는 날이 7일째로 바뀐다', () => {
    const week = thisWeek(TODAY);
    expect(withStart(week, '2027-01-20')).toEqual({ startDate: '2027-01-20', endDate: '2027-01-26' });
    expect(withStart(week, '2026-10-01')).toEqual({ startDate: '2026-10-01', endDate: '2026-12-26' });
    expect(withStart(week, '2026-12-26')).toEqual({ startDate: '2026-12-26', endDate: '2026-12-26' });
  });
  it('만들기 창을 열어 둔 채 날이 바뀌면 이번 주와 이번 달은 새 것이 되고, 고른 날은 끝난 것만 바뀐다', () => {
    expect(periodOn(thisWeek(TODAY), TODAY, '2026-12-27')).toEqual({ startDate: '2026-12-27', endDate: '2027-01-02' });
    expect(periodOn(thisMonth(TODAY), TODAY, '2027-01-01')).toEqual({ startDate: '2027-01-01', endDate: '2027-01-31' });
    expect(periodOn({ startDate: '2026-12-10', endDate: TODAY }, TODAY, '2026-12-27')).toEqual({ startDate: '2026-12-10', endDate: '2026-12-27' });
    expect(periodOn({ startDate: '2026-12-10', endDate: '2027-01-05' }, TODAY, '2026-12-27')).toEqual({ startDate: '2026-12-10', endDate: '2027-01-05' });
  });
  it('끝나는 날은 오늘과 시작하는 날 가운데 늦은 날부터다', () => {
    expect(earliestEnd({ startDate: '2026-12-01', endDate: '2026-12-31' }, TODAY)).toBe(TODAY);
    expect(earliestEnd({ startDate: '2027-01-03', endDate: '2027-01-09' }, TODAY)).toBe('2027-01-03');
  });
  it('달력은 어느 달이든 일요일에 시작하는 여섯 줄이다', () => {
    for (const month of ['2026-02', '2026-12', '2027-05', '2028-02']) {
      const days = calendarDays(month);
      expect(days).toHaveLength(42);
      expect(new Date(days[0]).getUTCDay()).toBe(0);
      expect(days).toContain(`${month}-01`);
    }
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

describe('문구 (FRD §14)', () => {
  it('기간', () => {
    expect(periodText({ startDate: '2026-12-20', endDate: '2026-12-26' })).toBe('12월 20일 ~ 26일');
    expect(periodText({ startDate: '2026-12-29', endDate: '2027-01-04' })).toBe('12월 29일 ~ 1월 4일');
    expect(periodText({ startDate: '2026-12-29', endDate: '2027-12-30' })).toBe('12월 29일 ~ 12월 30일');
    expect(periodText({ startDate: '2026-12-20', endDate: '2026-12-20' })).toBe('12월 20일');
  });
  it('이름을 정하지 않으면 기간으로 만들고, 이번 주가 끝나면 날짜로 바뀐다', () => {
    const week = { startDate: '2026-12-20', endDate: '2026-12-26' };
    expect(defaultName(week, TODAY)).toBe('이번 주 러너리즈');
    expect(defaultName(week, '2026-12-27')).toBe('12월 20일 ~ 26일 러너리즈');
    expect(defaultName({ startDate: '2026-12-01', endDate: '2026-12-31' }, '2027-02-01')).toBe('12월 러너리즈');
    expect(defaultName({ startDate: '2026-12-20', endDate: '2027-01-03' }, TODAY)).toBe('12월 20일 ~ 1월 3일 러너리즈');
  });
  it('끝나는 때와 남은 시간', () => {
    expect(untilText('2026-12-26', TODAY)).toBe('오늘 밤 12시까지');
    expect(untilText('2027-01-01', TODAY)).toBe('금요일 밤 12시까지');
    expect(untilText('2027-01-03', TODAY)).toBe('1월 3일 밤 12시까지');
    expect(leftText('2026-12-31', TODAY)).toBe('5일 남음');
    expect(leftText('2026-12-26', TODAY)).toBe('오늘 밤 12시까지');
  });
  it('상태 글', () => {
    expect(statusText({ filled: 0, members: 3, mine: false })).toBe('첫 러닝 기다리는 중');
    expect(statusText({ filled: 3, members: 4, mine: false })).toBe('3명 올림 · 내 차례');
    expect(statusText({ filled: 1, members: 3, mine: true })).toBe('내 러닝 올림 · 친구 기다리는 중');
    expect(statusText({ filled: 1, members: 1, mine: true })).toBe('내 러닝 올림 · 친구 기다리는 중');
    expect(statusText({ filled: 3, members: 4, mine: true })).toBe('나 포함 3명 올림');
    expect(statusText({ filled: 3, members: 3, mine: true })).toBe('3명 모두 올림');
    expect(statusText({ filled: 3, members: 4, mine: false }, true)).toBe('3명 올림');
  });
  it('카드 글은 상태와 남은 시간이고, 시작 전이면 사람 수와 시작하는 날이다', () => {
    expect(cardText(board('a'), TODAY)).toBe('나 포함 2명 올림 · 5일 남음');
    const future = board('b', { startDate: '2027-01-01', endDate: '2027-01-07', members: 4, filled: 0, mine: false });
    expect(cardText(future, TODAY)).toBe('4명 함께 · 1월 1일 시작');
    expect(isMyTurn(future, TODAY)).toBe(false);
    expect(isMyTurn(board('c', { mine: false }), TODAY)).toBe(true);
    expect(isMyTurn(board('c'), TODAY)).toBe(false);
  });
  it('모인 화면의 상태 줄', () => {
    const at = (over: Partial<BoardSummary>) => boardStatus(board('a', over), TODAY);
    expect(at({ filled: 3, members: 4 })).toBe('4명 중 3명 올림 · 5일 남음');
    expect(at({ filled: 4, members: 4 })).toBe('4명 모두 올림 · 5일 남음');
    expect(at({ filled: 1, members: 1, mine: true })).toBe('친구 기다리는 중 · 5일 남음');
    expect(at({ filled: 0, members: 1, mine: false })).toBe('첫 러닝 기다리는 중 · 5일 남음');
    expect(at({ filled: 0, members: 4, mine: false })).toBe('첫 러닝 기다리는 중 · 5일 남음');
    expect(at({ startDate: '2027-01-03', endDate: '2027-01-09', members: 4, filled: 0, mine: false })).toBe('4명 함께 · 1월 3일 시작');
    expect(at({ closed: true, filled: 3, members: 4 })).toBe('3명 올림');
    expect(at({ closed: true, filled: 0, members: 2, mine: false })).toBe('올린 러닝 없음');
  });
  it('빈 자리의 문구는 같은 날 모두에게 같고, 다음 날 바뀌고, 끝난 뒤에는 그대로다', () => {
    const id = '0d9f3c1e-aaaa-bbbb-cccc-1234567890ab';
    expect(seatText(id, '51', TODAY, false)).toBe(seatText(id, '51', TODAY, false));
    expect(seatText(id, '51', '2026-12-27', false)).not.toBe(seatText(id, '51', TODAY, false));
    // 나란히 들어온 여섯 명의 문구가 서로 다르다
    expect(new Set(['51', '52', '53', '54', '55', '56'].map((k) => seatText(id, k, TODAY, false))).size).toBe(6);
    expect(seatText(id, '51', '2027-02-01', true)).toBe(seatText(id, '51', TODAY, true));
    expect(['이번엔 쉬어 감', '이번엔 응원 담당', '다음을 위해 충전 중']).toContain(seatText(id, '51', TODAY, true));
    expect(typeof seatText(id, '', TODAY, true)).toBe('string');
  });
  it('화면에 3분의 1쯤 들어온 칸까지 센다', () => {
    const heights = [100, 100, 40, 100];
    expect(revealed(heights, 10, 0)).toBe(0);
    expect(revealed(heights, 10, 35)).toBe(1);
    expect(revealed(heights, 10, 144)).toBe(1);
    expect(revealed(heights, 10, 145)).toBe(2);
    expect(revealed(heights, 10, 999)).toBe(4);
  });
  it('친구 이름은 셋까지 쓴다', () => {
    expect(nameList(['민준', '하늘', '유진'])).toBe('민준, 하늘, 유진');
    expect(nameList(['민준', '하늘', '유진', '예린', '도윤'])).toBe('민준, 하늘, 유진 외 2명');
  });
  it('초대 글에는 이름, 기간, runary 링크가 들어간다', () => {
    const text = inviteMessage({ id: 'abc', name: '한강 러너들', startDate: '2026-12-20', endDate: '2026-12-26' }, TODAY);
    expect(text.split('\n')).toEqual([
      '러너리즈 초대가 왔어요', '친구들과 뛴 길을 한 장에 모으는 러닝 다이어리', '한강 러너들 · 12월 20일 ~ 26일', '',
      "링크가 안 열리면 이 메시지를 복사해 Runary 보관함의 '복사한 초대 붙여 넣기'를 눌러 주세요.", 'runary://drawing/invite/abc',
    ]);
  });
  it('이름이 기간 그대로면 초대 글에 기간을 두 번 쓰지 않는다', () => {
    const text = inviteMessage({ id: 'abc', name: null, startDate: '2027-01-20', endDate: '2027-01-28' }, TODAY);
    expect(text.split('\n')[2]).toBe('1월 20일 ~ 28일 러너리즈');
    expect(inviteMessage({ id: 'abc', name: null, ...thisWeek(TODAY) }, TODAY).split('\n')[2]).toBe('이번 주 러너리즈 · 12월 20일 ~ 26일');
  });
  it('초대받은 화면의 상태 글', () => {
    const b = { startDate: '2026-12-20', endDate: '2026-12-26', filled: 2, closed: false };
    expect(inviteStatus(b, '2026-12-22')).toBe('2명 올림 · 토요일 밤 12시까지');
    expect(inviteStatus({ ...b, filled: 0 }, '2026-12-22')).toBe('첫 러닝 기다리는 중 · 토요일 밤 12시까지');
    expect(inviteStatus(b, '2026-12-19')).toBe('12월 20일 시작');
    expect(inviteStatus({ ...b, closed: true }, '2026-12-28')).toBe('2명 올림');
  });
  it('로/으로', () => {
    expect(`한강 러너들${directionJosa('한강 러너들')}`).toBe('한강 러너들로');
    expect(directionJosa('이번 주 러너리즈')).toBe('로');
    expect(directionJosa('대학 동문')).toBe('으로');
    expect(directionJosa('Crew 7')).toBe('(으)로');
  });
  it('삭제 토스트는 지워지는 범위에 따라 다르다', () => {
    expect(deletedText([{ kind: 'video' }, { kind: 'video' }])).toBe('영상 2개 삭제됨');
    expect(deletedText([{ kind: 'board' }])).toBe('내 목록에서 1개 삭제됨');
    expect(deletedText([{ kind: 'board' }, { kind: 'video' }])).toBe('2개 삭제됨');
  });
});

describe('보관함 목록 (FRD §1)', () => {
  it('진행 중인 것은 끝나는 날이 가까운 순이고, 같으면 받은 순서를 지킨다', () => {
    const list = [board('새것', { endDate: '2027-01-05' }), board('옛것', { endDate: '2027-01-05' }), board('곧', { endDate: '2026-12-27' })];
    expect(sortOngoing(list).map((b) => b.id)).toEqual(['곧', '새것', '옛것']);
  });
  it('기기에 있던 진행 중인 것이 어제 끝났으면 아래 목록으로 내리고, 아무도 안 올렸으면 보이지 않는다', () => {
    const got = splitByToday(
      [board('남음'), board('끝남', { endDate: '2026-12-25' }), board('빈것', { endDate: '2026-12-25', filled: 0 })],
      [board('지난것', { endDate: '2026-12-10' })], TODAY);
    expect(got.ongoing.map((b) => b.id)).toEqual(['남음']);
    expect(got.ended.map((b) => b.id)).toEqual(['끝남', '지난것']);
  });
  it('내 영상과 러너리즈를 최신순으로 섞고, 러너리즈는 시작하는 날의 달에 둔다', () => {
    const boards = [board('연말', { startDate: '2026-12-29', endDate: '2027-01-04' }), board('11월', { startDate: '2026-11-22' })];
    const items = archiveItems({ videos: [video('v1', '2026-12-19'), video('v2', '2026-11-28')], boards, tab: 'all', more: false });
    expect(items.map((x) => x.id)).toEqual(['연말', 'v1', 'v2', '11월']);
    const rows = archiveRows(items, false);
    expect(rows.map((r) => (r.type === 'month' ? `${r.title} ${r.count}` : r.type === 'pair' ? r.items.map((x) => x.id).join('+') : r.type)))
      .toEqual(['2026년 12월 2', '연말+v1', '2026년 11월 2', 'v2+11월']);
  });
  it('탭은 한 가지만 보인다', () => {
    const all = { videos: [video('v1', '2026-12-19')], boards: [board('b')], more: false };
    expect(archiveItems({ ...all, tab: 'video' }).map((x) => x.id)).toEqual(['v1']);
    expect(archiveItems({ ...all, tab: 'board' }).map((x) => x.id)).toEqual(['b']);
  });
  it('뒤에 더 받을 러너리즈가 있으면 그보다 오래된 내 영상은 기다리고, 마지막 달의 개수를 쓰지 않는다', () => {
    const boards = [board('b1', { startDate: '2026-12-13' }), board('b2', { startDate: '2026-11-15' })];
    const videos = [video('v1', '2026-11-20'), video('v2', '2026-11-10')];
    const items = archiveItems({ videos, boards, tab: 'all', more: true });
    expect(items.map((x) => x.id)).toEqual(['b1', 'v1', 'b2']);
    expect(archiveRows(items, true).filter((r) => r.type === 'month')).toEqual([
      { type: 'month', key: '2026-12', title: '2026년 12월', count: 1 }, { type: 'month', key: '2026-11', title: '2026년 11월', count: null },
    ]);
  });
  it('첫 묶음을 새로 받아도 내려가며 받아 둔 뒤쪽은 남는다', () => {
    const e = (id: string, startDate: string) => board(id, { startDate });
    const now = { ongoing: [], ended: [e('d', '2026-12-06'), e('c', '2026-11-29'), e('b', '2026-11-22'), e('a', '2026-11-15')], next: 'x' };
    const fresh = { ongoing: [], ended: [e('f', '2026-12-13'), e('d', '2026-12-06'), e('c', '2026-11-29')], next: 'y' };
    const got = mergeFirstPage(now, fresh);
    expect(got.ended.map((b) => b.id)).toEqual(['f', 'd', 'c', 'b', 'a']);
    expect(got.next).toBe('x');
    expect(mergeFirstPage(null, fresh)).toBe(fresh);
    // 뒤가 없다고 하면 받은 것이 전부다
    expect(mergeFirstPage(now, { ...fresh, next: null }).ended).toHaveLength(3);
  });
  it('그사이 긴 것이 끝났으면 받아 둔 뒤쪽을 버리고 첫 묶음 끝부터 다시 받는다', () => {
    const long = board('long', { startDate: '2026-10-01' });
    const [d, c, b] = ['2026-12-20', '2026-12-13', '2026-09-06'].map((startDate) => board(startDate, { startDate }));
    const now = { ongoing: [long], ended: [d, c, b], next: null };
    const fresh = { ongoing: [], ended: [d, c], next: 'c' };
    expect(mergeFirstPage(now, fresh)).toBe(fresh);
    // 첫 묶음 안으로 들어온 것은 이미 보이므로 뒤쪽을 그대로 둔다
    expect(mergeFirstPage({ ...now, ongoing: [board('short', { startDate: '2026-12-21' })] }, fresh).ended).toHaveLength(3);
    expect(mergeFirstPage(now, { ...fresh, ongoing: [long] }).ended).toHaveLength(3);
  });
  it('아침에 뛴 기록이 전날로 보이지 않게 기기 날짜로 본다', () => {
    const d = new Date(2026, 11, 26, 6, 30);
    expect(runDay(d.toISOString())).toBe('2026-12-26');
    expect(runDay('2026-12-26')).toBe('2026-12-26');
  });
});
