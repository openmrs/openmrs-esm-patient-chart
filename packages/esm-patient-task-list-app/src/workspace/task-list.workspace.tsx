import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@carbon/react';
import { Add, ArrowLeft } from '@carbon/react/icons';
import { ExtensionSlot, userHasAccess, useSession, Workspace2 } from '@openmrs/esm-framework';
import { type PatientWorkspace2DefinitionProps, useShowPatientBanner } from '@openmrs/esm-patient-common-lib';
import { type Task } from './task-list.resource';
import AddTaskForm from './add-task-form.component';
import TaskListView from './task-list-view.component';
import TaskDetailsView from './task-details-view.component';
import styles from './task-list.scss';

type View = 'list' | 'form' | 'details' | 'edit';

const TaskListWorkspace: React.FC<PatientWorkspace2DefinitionProps<{}, {}>> = ({ groupProps }) => {
  const patient = groupProps?.patient;
  const patientUuid = groupProps?.patientUuid ?? '';
  const activeVisit = groupProps?.activeVisit;
  const { t } = useTranslation();
  const session = useSession();
  const canManageTasks = userHasAccess('Manage Tasks', session?.user);
  const shouldShowPatientBanner = useShowPatientBanner(groupProps);
  const [view, setView] = useState<View>('list');
  const [selectedTaskUuid, setSelectedTaskUuid] = useState<string | null>(null);

  const handleTaskClick = (task: Task) => {
    setSelectedTaskUuid(task.uuid);
    setView('details');
  };

  const handleEdit = (task: Task) => {
    setSelectedTaskUuid(task.uuid);
    setView('edit');
  };

  const handleEditComplete = () => {
    setView('details');
  };

  const handleBackClick = () => {
    if (view === 'edit') {
      setView('details');
      return;
    }
    setView('list');
    setSelectedTaskUuid(null);
  };

  const backText =
    view === 'edit' ? t('backToTaskDetails', 'Back to task details') : t('backToTaskList', 'Back to task list');

  const title = (() => {
    switch (view) {
      case 'form':
        return t('addTask', 'Add task');
      case 'edit':
        return t('editTask', 'Edit task');
      case 'details':
        return t('taskDetails', 'Task details');
      case 'list':
      default:
        return t('taskListWorkspaceTitle', 'Task list');
    }
  })();

  return (
    <Workspace2 title={title}>
      {shouldShowPatientBanner && patient && patientUuid && (
        <ExtensionSlot name="patient-header-slot" state={{ patient, patientUuid, hideActionsOverflow: true }} />
      )}
      <div className={styles.workspaceContainer}>
        {['form', 'details', 'edit'].includes(view) && (
          <div className={styles.backButton}>
            <Button
              kind="ghost"
              renderIcon={(props) => <ArrowLeft size={16} {...props} />}
              iconDescription={backText}
              onClick={handleBackClick}
              size="sm"
            >
              <span>{backText}</span>
            </Button>
          </div>
        )}
        {view === 'form' && (
          <AddTaskForm patientUuid={patientUuid} activeVisit={activeVisit} onClose={() => setView('list')} />
        )}
        {view === 'list' && <TaskListView patientUuid={patientUuid} onTaskClick={handleTaskClick} />}
        {view === 'list' && canManageTasks && (
          <div className={styles.addTaskButtonContainer}>
            <Button
              kind="ghost"
              renderIcon={(props) => <Add size={16} {...props} />}
              iconDescription={t('addTask', 'Add task')}
              onClick={() => setView('form')}
            >
              {t('addTask', 'Add task')}
            </Button>
          </div>
        )}
        {view === 'details' && selectedTaskUuid && (
          <TaskDetailsView
            patientUuid={patientUuid}
            taskUuid={selectedTaskUuid}
            onBack={handleBackClick}
            onEdit={handleEdit}
          />
        )}
        {view === 'edit' && selectedTaskUuid && (
          <AddTaskForm
            patientUuid={patientUuid}
            activeVisit={activeVisit}
            onClose={handleEditComplete}
            editTaskUuid={selectedTaskUuid}
          />
        )}
      </div>
    </Workspace2>
  );
};

export default TaskListWorkspace;
