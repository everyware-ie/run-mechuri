import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { HealthConsent } from './health-consent';
import { BigButton } from './sheet';

jest.mock('./privacy-policy-link', () => ({ PrivacyPolicyLink: () => null }));
jest.mock('expo-router', () => ({ useIsFocused: () => true }));

let r: ReactTestRenderer;
const press = (title: string) => act(async () => { r.root.findAllByType(BigButton).find((b) => b.props.title === title)!.props.onPress(); });
const texts = () => r.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));

test.each(['records', 'recap'] as const)('%s: 저장하는 것, 쓰는 곳, 보관 기간, 동의하지 않을 때를 모두 알린다', (kind) => {
  act(() => { r = create(<HealthConsent kind={kind} onAnswer={() => {}} />); });
  expect(texts()).toEqual(expect.arrayContaining(['저장하는 것', '쓰는 곳', '보관 기간', '탈퇴할 때까지']));
  expect(texts().join('\n')).toContain('동의하지 않아도');
});

test('두 번 눌러도 처음 답만 전하고, 저장하지 못하면 다시 누를 수 있다', async () => {
  const onAnswer = jest.fn().mockResolvedValue(undefined);
  act(() => { r = create(<HealthConsent kind="recap" onAnswer={onAnswer} />); });
  await press('동의하지 않을게요'); await press('동의할게요');
  expect(onAnswer.mock.calls).toEqual([[false]]);

  onAnswer.mockReset().mockRejectedValueOnce(new Error('disk'));
  act(() => { r = create(<HealthConsent kind="records" onAnswer={onAnswer} />); });
  await press('동의할게요');
  expect(texts()).toContain('저장하지 못했어요. 다시 눌러 주세요.');
  await press('동의할게요');
  expect(onAnswer).toHaveBeenCalledTimes(2);
});
