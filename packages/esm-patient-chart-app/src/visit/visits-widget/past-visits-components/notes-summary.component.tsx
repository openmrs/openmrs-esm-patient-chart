import React, { useMemo } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { useConfig, type Visit } from '@openmrs/esm-framework';
import { EmptyState } from '@openmrs/esm-patient-common-lib';
import { type ChartConfig } from '../../../config-schema';
import { extractVisitNotes, type Note } from '../visit.resource';
import styles from '../visit-detail-overview.scss';

interface NotesSummaryProps {
  notes?: Array<Note>;
  visit?: Visit;
}

const NotesSummary: React.FC<NotesSummaryProps> = ({ notes, visit }) => {
  const { t } = useTranslation();
  const { notesConceptUuids } = useConfig<ChartConfig>();

  const resolvedNotes = useMemo(
    () => notes ?? extractVisitNotes(visit, notesConceptUuids),
    [notes, notesConceptUuids, visit],
  );

  if (resolvedNotes.length === 0) {
    return <EmptyState displayText={t('notes__lower', 'notes')} headerTitle={t('notes', 'Notes')} />;
  }

  return (
    <>
      {resolvedNotes.map((note: Note, index) => (
        <div className={styles.notesContainer} key={index}>
          <p className={classNames(styles.noteText, styles.bodyLong01)}>{note.note}</p>
          <p className={styles.metadata}>
            {note.time} {note.provider.name ? <span>&middot; {note.provider.name} </span> : null}
            {note.provider.role ? <span>&middot; {note.provider.role}</span> : null}
          </p>
        </div>
      ))}
    </>
  );
};

export default NotesSummary;
