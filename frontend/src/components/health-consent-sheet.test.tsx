import { Modal, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import RecapScreen from '../app/recap';
import { HealthConsentSheet } from './health-consent-sheet';

// FRD: account-login §5-0 저장 동의. 내 정보의 스위치는 me-screen.test.tsx에서 본다
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() }, useIsFocused: () => true,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(callback, [callback]);
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('./policy-links', () => ({ PolicyLink: () => null, PolicyLinks: () => null }));
jest.mock('./recap-cards', () => ({ RecapCards: () => null }));
jest.mock('./recap-story', () => ({ StoryCard: () => null }));
jest.mock('./recap-source-pick', () => ({ RecapSourcePick: () => null }));
jest.mock('@/lib/navigation', () => ({ goBackOrHome: jest.fn(), goToLogin: jest.fn() }));
jest.mock('@/lib/pending-delete', () => ({ leaveDeletes: jest.fn() }));
jest.mock('@/lib/push', () => ({ forgetPush: jest.fn() }));
jest.mock('@/lib/account', () => ({ fetchMe: async () => ({ nickname: '서연', provider: 'APPLE' }), getSavedToken: async () => 'tok', forgetSession: jest.fn() }));
jest.mock('@/lib/recap-sync', () => ({ recapToken: async () => 'tok', recordRecapEvent: jest.fn(), syncRecapRuns: jest.fn() }));
let mockAnswer: 'yes' | 'no' | null = null;
jest.mock('@/lib/health-consent', () => ({ getHealthConsent: async () => mockAnswer }));
const mockSave = jest.fn(async (_yes: boolean) => {});
jest.mock('@/lib/backup', () => ({
  answerHealthConsent: (yes: boolean) => mockSave(yes), stopBackup: jest.fn(),
  useBackupState: () => ({ progress: null, remaining: 0, lastBackupAt: null, needsConsent: false }),
}));
const mockAuthorize = jest.fn(async () => true);
jest.mock('../../modules/health-kit-bridge/src/HealthKitBridgeModule', () => ({ __esModule: true, default: { requestAuthorization: () => mockAuthorize(), getRecapRuns: async () => [] } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let r: ReactTestRenderer;
const render = async (node: React.ReactElement) => { await act(async () => { r = create(node); }); };
const texts = () => r.root.findAllByType(Text).map((t) => [t.props.children].flat().join('')).join('\n');
const press = async (label: string) => {
  let node = r.root.findAllByType(Text).find((n) => [n.props.children].flat().join('') === label)!.parent!;
  while (typeof node.props.onPress !== 'function') node = node.parent!;
  await act(async () => { node.props.onPress(); });
};
const asking = () => r.root.findByType(HealthConsentSheet).props.visible;

beforeEach(() => { jest.clearAllMocks(); mockAnswer = null; mockSave.mockResolvedValue(undefined); });
afterEach(() => act(() => r.unmount()));

test('처음부터 건강 앱 달리기, 경로와 심박, 보관 기간, 거절해도 된다는 것을 알리고, 나머지 항목은 눌러서 본다', async () => {
  await render(<HealthConsentSheet visible onAnswer={async () => {}} onClose={() => {}} />);
  for (const word of ['건강 앱 달리기', '경로, 심박', '탈퇴하면 지워요', '동의하지 않아도']) expect(texts()).toContain(word);
  expect(texts()).not.toContain('케이던스');
  await press('저장하는 항목 보기');
  for (const word of ['케이던스', '실내 여부', '백업', '탈퇴할 때까지', '동의하지 않아도']) expect(texts()).toContain(word);
});

test('두 번 눌러도 처음 답만 전하고, 저장하지 못하면 다시 누를 수 있다', async () => {
  const onAnswer = jest.fn().mockResolvedValue(undefined);
  await render(<HealthConsentSheet visible onAnswer={onAnswer} onClose={() => {}} />);
  await press('괜찮아요'); await press('동의할게요');
  expect(onAnswer.mock.calls).toEqual([[false]]);
  act(() => r.unmount());

  onAnswer.mockReset().mockRejectedValueOnce(new Error('disk'));
  await render(<HealthConsentSheet visible onAnswer={onAnswer} onClose={() => {}} />);
  await press('동의할게요');
  expect(texts()).toContain('저장하지 못했어요. 다시 눌러 주세요.');
  await press('동의할게요');
  expect(onAnswer).toHaveBeenCalledTimes(2);
});

test('리캡: 답하기 전에는 건강 앱을 읽지 않고, 답하면 창이 다 내려간 뒤에 읽는다. 답이 있으면 묻지 않는다', async () => {
  const dismissed = () => act(async () => { r.root.findByType(Modal).props.onDismiss(); });
  await render(<RecapScreen />);
  await press('내 러닝 리캡 만들기');
  expect(asking()).toBe(true);
  await act(async () => { r.root.findByType(HealthConsentSheet).props.onClose(); });
  await dismissed();
  expect([asking(), mockAuthorize.mock.calls.length, mockSave.mock.calls.length]).toEqual([false, 0, 0]);

  await press('내 러닝 리캡 만들기'); await press('괜찮아요');
  expect([asking(), mockSave.mock.calls, mockAuthorize.mock.calls.length]).toEqual([false, [[false]], 0]);
  await dismissed();
  expect(mockAuthorize).toHaveBeenCalledTimes(1);
  act(() => r.unmount());

  mockAnswer = 'no'; mockAuthorize.mockClear();
  await render(<RecapScreen />);
  await press('내 러닝 리캡 만들기');
  expect([asking(), mockAuthorize.mock.calls.length]).toEqual([false, 1]);
});
