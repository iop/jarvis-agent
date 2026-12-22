import type { TaskStage } from '@jarvis/shared';
import { Icon } from '../../../components/Icon';
import { RelativeTime } from '../../../components/RelativeTime';
import styles from './Card.module.css';

const LABEL = {
  answer: 'Needs your answer',
  decision: 'Needs your decision',
  permission: 'Needs your permission',
} as const;

/** GR-27: the label row on top of a card that needs the owner. Words and an icon, not colour alone. */
export function WaitingLine({
  kind,
  stage,
  at,
}: {
  kind: keyof typeof LABEL;
  stage: TaskStage | null | undefined;
  at: string;
}) {
  return (
    <p className={styles.stageLine}>
      <strong>
        <Icon name="bell" size="sm" />
        {LABEL[kind]}
      </strong>
      {stage ? <span>· {stage}</span> : null}
      <span>
        · asked <RelativeTime at={at} />
      </span>
    </p>
  );
}
