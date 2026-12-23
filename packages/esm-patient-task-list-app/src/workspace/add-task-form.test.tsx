import React from 'react';
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  getDefaultsFromConfigSchema,
  showSnackbar,
  useConfig,
  useLayoutType,
  type Visit,
} from '@openmrs/esm-framework';
import AddTaskForm from './add-task-form.component';
import {
  useTask,
  saveTask,
  updateTask,
  useFetchProviders,
  useProviderRoles,
  useSystemTasks,
  type SystemTask,
  type Task,
} from './task-list.resource';
import { configSchema, type Config } from '../config-schema';

const emptySystemTasks: never[] = [];
vi.mock('./task-list.resource', () => ({
  useTask: vi.fn(),
  saveTask: vi.fn(),
  updateTask: vi.fn(),
  taskListSWRKey: vi.fn((patientUuid) => `tasks-${patientUuid}`),
  useFetchProviders: vi.fn(),
  useProviderRoles: vi.fn(),
  getPriorityLabel: vi.fn((priority) => priority),
  useSystemTasks: vi.fn(() => ({ systemTasks: emptySystemTasks, isLoading: false })),
}));

const mockUseTask = vi.mocked(useTask);
const mockSaveTask = vi.mocked(saveTask);
const mockUpdateTask = vi.mocked(updateTask);
const mockUseFetchProviders = vi.mocked(useFetchProviders);
const mockUseProviderRoles = vi.mocked(useProviderRoles);
const mockUseSystemTasks = vi.mocked(useSystemTasks);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockUseConfig = vi.mocked(useConfig<Config>);

const mockActiveVisit = { uuid: 'active-visit-uuid' } as Visit;

describe('AddTaskForm', () => {
  const patientUuid = 'patient-uuid-123';
  const mockOnClose = vi.fn();

  const baseTask: Task = {
    uuid: 'task-uuid-456',
    name: 'Existing Task',
    status: 'not-started',
    createdDate: new Date('2024-01-15T10:00:00Z'),
    completed: false,
    createdBy: 'Test User',
    rationale: 'Test rationale',
    priority: 'high',
    dueDate: {
      type: 'DATE',
      date: new Date('2024-01-20T10:00:00Z'),
    },
    assignee: {
      uuid: 'provider-uuid-789',
      display: 'Dr. Test Provider',
      type: 'person',
    },
  };

  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
    });

    // Default mocks
    mockUseTask.mockReturnValue({
      task: null,
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });

    mockUseFetchProviders.mockReturnValue({
      providers: [],
      setProviderQuery: vi.fn(),
      isLoading: false,
      error: null,
    });

    mockUseProviderRoles.mockReturnValue({ providerRoleOptions: [], isLoading: false });

    mockSaveTask.mockResolvedValue({} as any);
    mockUpdateTask.mockResolvedValue({} as any);
  });

  describe('Create mode (no editTaskUuid)', () => {
    it('should render the form with empty fields', () => {
      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      expect(screen.getByLabelText(/task name/i)).toHaveValue('');
      expect(screen.getByText(/add task/i)).toBeInTheDocument();
      expect(screen.getByText(/discard/i)).toBeInTheDocument();
    });

    it('should call saveTask when submitting in create mode', async () => {
      const user = userEvent.setup();

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      const taskNameInput = screen.getByLabelText(/task name/i);
      await user.type(taskNameInput, 'New Task');

      const addButton = screen.getByRole('button', { name: /add task/i });
      await user.click(addButton);

      await waitFor(() => {
        expect(mockSaveTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            name: 'New Task',
          }),
        );
      });

      expect(mockUpdateTask).not.toHaveBeenCalled();
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Task added',
          kind: 'success',
        }),
      );
      expect(mockOnClose).toHaveBeenCalled();
    });

    it('should default to "None" due date and submit without a dueDate', async () => {
      const user = userEvent.setup();

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      // "None" tab should be selected by default
      const noneTab = screen.getByRole('tab', { name: /^none$/i });
      expect(noneTab).toHaveAttribute('aria-selected', 'true');

      const taskNameInput = screen.getByLabelText(/task name/i);
      await user.type(taskNameInput, 'Task Without Due Date');

      const addButton = screen.getByRole('button', { name: /add task/i });
      await user.click(addButton);

      await waitFor(() => {
        expect(mockSaveTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            name: 'Task Without Due Date',
            dueDate: undefined,
          }),
        );
      });
    });

    it('should select "None" when editing a task with no due date', async () => {
      const taskWithNoDueDate: Task = {
        ...baseTask,
        dueDate: undefined,
      };

      mockUseTask.mockReturnValue({
        task: taskWithNoDueDate,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      const noneTab = screen.getByRole('tab', { name: /^none$/i });
      expect(noneTab).toHaveAttribute('aria-selected', 'true');
    });

    it('should show error snackbar when saveTask fails', async () => {
      const user = userEvent.setup();
      mockSaveTask.mockRejectedValue(new Error('Network error'));

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      const taskNameInput = screen.getByLabelText(/task name/i);
      await user.type(taskNameInput, 'New Task');

      const addButton = screen.getByRole('button', { name: /add task/i });
      await user.click(addButton);

      await waitFor(() => {
        expect(mockShowSnackbar).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Task add failed',
            kind: 'error',
          }),
        );
      });

      expect(mockOnClose).not.toHaveBeenCalled();
    });
  });

  describe('Edit mode (with editTaskUuid)', () => {
    const editTaskUuid = 'task-uuid-456';

    beforeEach(() => {
      mockUseTask.mockReturnValue({
        task: baseTask,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });
    });

    it('should render the form with "Save task" and "Cancel" buttons', async () => {
      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={editTaskUuid}
        />,
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /save task/i })).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
      expect(screen.queryByText(/add task/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/discard/i)).not.toBeInTheDocument();
    });

    it('should pre-populate form fields with existing task data', async () => {
      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={editTaskUuid}
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Check rationale is populated
      const rationaleTextarea = screen.getByPlaceholderText(/add a note here/i);
      expect(rationaleTextarea).toHaveValue('Test rationale');

      // Check due date picker is shown (DATE type shows the date input)
      // Wait for the date picker to render (react-hook-form reset + watch timing)
      await waitFor(() => {
        expect(screen.getByLabelText(/due date/i)).toBeInTheDocument();
      });

      // Check priority is shown in the combobox input
      const priorityInput = screen.getByRole('combobox', { name: /priority/i });
      expect(priorityInput).toHaveValue('high');

      // Check assignee is shown in the combobox input
      const assigneeInput = screen.getByRole('combobox', { name: /^assign to provider$/i });
      expect(assigneeInput).toHaveValue('Dr. Test Provider');
    });

    it('should call updateTask when submitting in edit mode', async () => {
      const user = userEvent.setup();

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={editTaskUuid}
        />,
      );

      // Wait for form to be populated
      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Modify the task name
      const taskNameInput = screen.getByLabelText(/task name/i);
      await user.clear(taskNameInput);
      await user.type(taskNameInput, 'Updated Task Name');

      const saveButton = screen.getByRole('button', { name: /save task/i });
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            uuid: editTaskUuid,
            name: 'Updated Task Name',
          }),
        );
      });

      expect(mockSaveTask).not.toHaveBeenCalled();
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Task updated',
          kind: 'success',
        }),
      );
      expect(mockOnClose).toHaveBeenCalled();
    });

    it('should show error snackbar when updateTask fails', async () => {
      const user = userEvent.setup();
      mockUpdateTask.mockRejectedValue(new Error('Network error'));

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={editTaskUuid}
        />,
      );

      // Wait for form to be populated
      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      const saveButton = screen.getByRole('button', { name: /save task/i });
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockShowSnackbar).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Unable to update task',
            kind: 'error',
          }),
        );
      });

      expect(mockOnClose).not.toHaveBeenCalled();
    });

    it('should preserve existing task properties when updating', async () => {
      const user = userEvent.setup();

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={editTaskUuid}
        />,
      );

      // Wait for form to be populated
      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      const saveButton = screen.getByRole('button', { name: /save task/i });
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            uuid: baseTask.uuid,
            status: baseTask.status,
            createdDate: baseTask.createdDate,
            completed: baseTask.completed,
            createdBy: baseTask.createdBy,
            priority: baseTask.priority,
            assignee: expect.objectContaining({
              uuid: baseTask.assignee.uuid,
              type: 'person',
            }),
            dueDate: expect.objectContaining({
              type: 'DATE',
              date: baseTask.dueDate.date,
            }),
          }),
        );
      });
    });

    it('should display the correct local due date when editing a task near a UTC day boundary', async () => {
      vi.stubEnv('TZ', 'Africa/Nairobi');
      try {
        const taskWithBoundaryDate: Task = {
          ...baseTask,
          dueDate: {
            type: 'DATE',
            // 22:00 UTC on Jan 19 = 01:00 EAT on Jan 20 — the real due date is the 20th,
            // but the pre-fix code (.toISOString().split('T')[0]) would show the 19th.
            date: new Date('2024-01-19T22:00:00.000Z'),
          },
        };

        mockUseTask.mockReturnValue({
          task: taskWithBoundaryDate,
          isLoading: false,
          error: null,
          mutate: vi.fn(),
        });

        render(
          <AddTaskForm
            patientUuid={patientUuid}
            activeVisit={mockActiveVisit}
            onClose={mockOnClose}
            editTaskUuid={editTaskUuid}
          />,
        );

        await waitFor(() => {
          expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
        });

        await waitFor(() => {
          expect(screen.getByRole('textbox', { name: /due date/i })).toHaveValue('20/01/2024');
        });
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe('Edit mode with different due date types', () => {
    it('should select DATE tab and show date picker when editing task with DATE due date', async () => {
      mockUseTask.mockReturnValue({
        task: baseTask, // baseTask has dueDate.type = 'DATE'
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Verify DATE tab is selected
      const dateTab = screen.getByRole('tab', { name: /^date$/i });
      expect(dateTab).toHaveAttribute('aria-selected', 'true');

      // Verify other tabs are not selected
      const thisVisitTab = screen.getByRole('tab', { name: /this visit/i });
      const nextVisitTab = screen.getByRole('tab', { name: /next visit/i });
      expect(thisVisitTab).toHaveAttribute('aria-selected', 'false');
      expect(nextVisitTab).toHaveAttribute('aria-selected', 'false');

      // Verify date input is shown
      // Wait for the date picker to render (react-hook-form reset + watch timing)
      await waitFor(() => {
        expect(screen.getByLabelText(/due date/i)).toBeInTheDocument();
      });
    });

    it('should select THIS_VISIT tab when editing task with THIS_VISIT due date', async () => {
      const taskWithThisVisit: Task = {
        ...baseTask,
        dueDate: {
          type: 'THIS_VISIT',
          referenceVisitUuid: 'visit-uuid-123',
        },
      };

      mockUseTask.mockReturnValue({
        task: taskWithThisVisit,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Verify THIS_VISIT tab is selected
      const thisVisitTab = screen.getByRole('tab', { name: /this visit/i });
      expect(thisVisitTab).toHaveAttribute('aria-selected', 'true');

      // Verify other tabs are not selected
      const dateTab = screen.getByRole('tab', { name: /^date$/i });
      const nextVisitTab = screen.getByRole('tab', { name: /next visit/i });
      expect(dateTab).toHaveAttribute('aria-selected', 'false');
      expect(nextVisitTab).toHaveAttribute('aria-selected', 'false');

      // Verify date input is NOT shown (visit-based due dates don't show date picker)
      expect(screen.queryByDisplayValue('20/01/2024')).not.toBeInTheDocument();
    });

    it('should select NEXT_VISIT tab when editing task with NEXT_VISIT due date', async () => {
      const taskWithNextVisit: Task = {
        ...baseTask,
        dueDate: {
          type: 'NEXT_VISIT',
          referenceVisitUuid: 'visit-uuid-456',
        },
      };

      mockUseTask.mockReturnValue({
        task: taskWithNextVisit,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Verify NEXT_VISIT tab is selected
      const nextVisitTab = screen.getByRole('tab', { name: /next visit/i });
      expect(nextVisitTab).toHaveAttribute('aria-selected', 'true');

      // Verify other tabs are not selected
      const dateTab = screen.getByRole('tab', { name: /^date$/i });
      const thisVisitTab = screen.getByRole('tab', { name: /this visit/i });
      expect(dateTab).toHaveAttribute('aria-selected', 'false');
      expect(thisVisitTab).toHaveAttribute('aria-selected', 'false');
    });

    it('should preserve referenceVisitUuid when editing a visit-based task', async () => {
      const user = userEvent.setup();
      const taskWithThisVisit: Task = {
        ...baseTask,
        dueDate: {
          type: 'THIS_VISIT',
          referenceVisitUuid: 'original-visit-uuid-999',
        },
      };

      mockUseTask.mockReturnValue({
        task: taskWithThisVisit,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      const saveButton = screen.getByRole('button', { name: /save task/i });
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            dueDate: expect.objectContaining({
              type: 'THIS_VISIT',
              referenceVisitUuid: 'original-visit-uuid-999',
            }),
          }),
        );
      });
    });

    it('should send provider role assignee when updating task with role assignment', async () => {
      const user = userEvent.setup();
      const taskWithRoleAssignee: Task = {
        ...baseTask,
        assignee: {
          uuid: 'role-uuid-123',
          display: 'Nurse Role',
          type: 'role',
        },
      };

      mockUseTask.mockReturnValue({
        task: taskWithRoleAssignee,
        isLoading: false,
        error: null,
        mutate: vi.fn(),
      });

      mockUseConfig.mockReturnValue({
        ...getDefaultsFromConfigSchema(configSchema),
        allowAssigningProviderRole: true,
      });

      render(
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid="task-uuid-456"
        />,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/task name/i)).toHaveValue('Existing Task');
      });

      // Verify the role is displayed in the provider role combobox
      const roleInput = screen.getByRole('combobox', { name: /assign to provider role/i });
      expect(roleInput).toHaveValue('Nurse Role');

      const saveButton = screen.getByRole('button', { name: /save task/i });
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({
            assignee: expect.objectContaining({
              uuid: 'role-uuid-123',
              type: 'role',
            }),
          }),
        );
      });
    });
  });

  describe('System tasks', () => {
    const systemTasks: SystemTask[] = [
      {
        uuid: 'system-task-uuid',
        name: 'foot-exam',
        title: 'Foot exam',
        priority: 'low',
        rationale: 'Default rationale',
        defaultAssigneeRoleUuid: 'role-uuid',
        defaultAssigneeRoleDisplay: 'Nurse',
      },
    ];

    const savedDetails = {
      rationale: 'Test rationale',
      priority: 'high',
      assignee: { uuid: 'provider-uuid-789', display: 'Dr. Test Provider', type: 'person' },
    };

    const taskNameInput = () => screen.getByRole('combobox', { name: /task name/i });
    const rationaleInput = () => screen.getByRole('textbox', { name: /explain briefly/i });
    const priorityInput = () => screen.getByRole('combobox', { name: /priority/i });

    const renderEditForm = (task: Partial<Task>) => {
      const editedTask = { ...baseTask, ...task };
      mockUseTask.mockReturnValue({ task: editedTask, isLoading: false, error: null, mutate: vi.fn() });
      const form = (
        <AddTaskForm
          patientUuid={patientUuid}
          activeVisit={mockActiveVisit}
          onClose={mockOnClose}
          editTaskUuid={baseTask.uuid}
        />
      );
      return { form, ...render(form) };
    };

    beforeEach(() => {
      mockUseSystemTasks.mockReturnValue({ systemTasks, isLoading: false, error: undefined });
    });

    afterEach(() => {
      mockUseSystemTasks.mockReturnValue({ systemTasks: emptySystemTasks, isLoading: false, error: undefined });
    });

    it('should keep the saved details when editing a task made from a system task', async () => {
      const user = userEvent.setup();
      renderEditForm({ name: 'Foot exam', systemTaskUuid: 'system-task-uuid' });

      expect(screen.getByText(/task name cannot be changed/i)).toBeInTheDocument();
      expect(rationaleInput()).toHaveValue('Test rationale');
      expect(priorityInput()).toHaveValue('high');

      await user.click(screen.getByRole('button', { name: /save task/i }));

      await waitFor(() =>
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({ name: 'Foot exam', systemTaskUuid: 'system-task-uuid', ...savedDetails }),
        ),
      );
    });

    it('should keep the saved details when the system tasks load after the task', async () => {
      const user = userEvent.setup();
      mockUseSystemTasks.mockReturnValue({ systemTasks: emptySystemTasks, isLoading: true, error: undefined });
      const { form, rerender } = renderEditForm({ name: 'Foot exam', systemTaskUuid: 'system-task-uuid' });

      mockUseSystemTasks.mockReturnValue({ systemTasks, isLoading: false, error: undefined });
      rerender(form);

      expect(await screen.findByText(/task name cannot be changed/i)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /save task/i }));

      await waitFor(() =>
        expect(mockUpdateTask).toHaveBeenCalledWith(patientUuid, expect.objectContaining(savedDetails)),
      );
    });

    it('should keep the saved details when renaming a custom task', async () => {
      const user = userEvent.setup();
      renderEditForm({ name: 'Call the family' });

      await user.type(taskNameInput(), ' again');
      expect(taskNameInput()).toHaveValue('Call the family again');
      await user.click(screen.getByRole('button', { name: /save task/i }));

      await waitFor(() =>
        expect(mockUpdateTask).toHaveBeenCalledWith(
          patientUuid,
          expect.objectContaining({ name: 'Call the family again', ...savedDetails }),
        ),
      );
    });

    it('should let the user replace the whole name of a custom task', async () => {
      const user = userEvent.setup();
      renderEditForm({ name: 'Call the family' });

      await user.clear(taskNameInput());
      await user.type(taskNameInput(), 'Visit the family');

      expect(taskNameInput()).toHaveValue('Visit the family');
      expect(rationaleInput()).toHaveValue('Test rationale');
    });

    it('should fill in the defaults of a system task when the user selects it, and clear them for another name', async () => {
      const user = userEvent.setup();
      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      await user.click(taskNameInput());
      await user.click(screen.getByRole('option', { name: 'Foot exam' }));
      expect(rationaleInput()).toHaveValue('Default rationale');
      expect(priorityInput()).toHaveValue('low');

      await user.type(taskNameInput(), ' at home');
      expect(screen.getByText('Custom task')).toBeInTheDocument();
      expect(rationaleInput()).toHaveValue('');
      expect(priorityInput()).toHaveValue('');
    });

    it('should keep what the user entered before typing the name of a custom task', async () => {
      const user = userEvent.setup();
      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      await user.type(rationaleInput(), 'Lives alone');
      await user.type(taskNameInput(), 'Call the family');

      expect(taskNameInput()).toHaveValue('Call the family');
      expect(rationaleInput()).toHaveValue('Lives alone');
    });
  });

  describe('Provider role field visibility', () => {
    it('hides the "Assign to provider role" field when no provider roles exist', () => {
      mockUseProviderRoles.mockReturnValue({ providerRoleOptions: [], isLoading: false });

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      expect(screen.queryByRole('combobox', { name: /assign to provider role/i })).not.toBeInTheDocument();
    });

    it('shows the "Assign to provider role" field when provider roles exist', () => {
      mockUseProviderRoles.mockReturnValue({
        providerRoleOptions: [{ id: 'role-uuid-123', label: 'Nurse' }],
        isLoading: false,
      });

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      expect(screen.getByRole('combobox', { name: /assign to provider role/i })).toBeInTheDocument();
    });

    it('shows the "Assign to provider role" field while provider roles are loading', () => {
      mockUseProviderRoles.mockReturnValue({ providerRoleOptions: [], isLoading: true });

      render(<AddTaskForm patientUuid={patientUuid} activeVisit={mockActiveVisit} onClose={mockOnClose} />);

      expect(screen.getByRole('combobox', { name: /assign to provider role/i })).toBeInTheDocument();
    });
  });
});
