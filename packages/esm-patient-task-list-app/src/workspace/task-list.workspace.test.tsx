import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { userHasAccess } from '@openmrs/esm-framework';
import TaskListWorkspace from './task-list.workspace';

vi.mock('./task-list.resource', () => ({
  useTaskList: vi.fn(),
  useTask: vi.fn(() => ({ task: null, isLoading: false, error: null, mutate: vi.fn() })),
}));

// Mock child components to avoid heavy dependency chains
vi.mock('./task-list-view.component', () => ({
  default: function MockTaskListView({ onTaskClick }: { onTaskClick?: (task: any) => void }) {
    return (
      <div data-testid="task-list-view">
        <button onClick={() => onTaskClick?.({ uuid: 'task-1', name: 'Mock Task' })}>Mock Task</button>
      </div>
    );
  },
}));

vi.mock('./add-task-form.component', () => ({
  default: function MockAddTaskForm({ onClose, editTaskUuid }: { onClose: () => void; editTaskUuid?: string }) {
    return (
      <div data-testid={editTaskUuid ? 'edit-task-form' : 'add-task-form'}>
        <span>{editTaskUuid ? 'Editing task' : 'Adding task'}</span>
        <button onClick={onClose}>Form back</button>
      </div>
    );
  },
}));

vi.mock('./task-details-view.component', () => ({
  default: function MockTaskDetailsView({ onBack, onEdit }: { onBack: () => void; onEdit?: (task: any) => void }) {
    return (
      <div data-testid="task-details-view">
        <span>Task details</span>
        <button onClick={onBack}>Details back</button>
        {onEdit && <button onClick={() => onEdit({ uuid: 'task-1', name: 'Mock Task' })}>Edit</button>}
      </div>
    );
  },
}));

const mockUserHasAccess = vi.mocked(userHasAccess);

const defaultProps = {
  groupProps: { patientUuid: 'patient-uuid-123', activeVisit: { uuid: 'visit-uuid' } },
};

describe('TaskListWorkspace', () => {
  beforeEach(() => {
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Manage Tasks');
  });

  it('shows the Add task button when the user has the Manage Tasks privilege', () => {
    render(<TaskListWorkspace {...(defaultProps as any)} />);

    expect(screen.getByRole('button', { name: /add task/i })).toBeInTheDocument();
  });

  it('hides the Add task button but still opens tasks without the Manage Tasks privilege', async () => {
    const user = userEvent.setup();
    mockUserHasAccess.mockReturnValue(false);

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    expect(screen.getByTestId('task-list-view')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add task/i })).not.toBeInTheDocument();

    await user.click(screen.getByText('Mock Task'));

    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();
  });

  it('renders the task list view by default', () => {
    render(<TaskListWorkspace {...(defaultProps as any)} />);

    expect(screen.getByTestId('task-list-view')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add task/i })).toBeInTheDocument();
  });

  it('does not show back button in list view', () => {
    render(<TaskListWorkspace {...(defaultProps as any)} />);

    expect(screen.queryByText(/back to task list/i)).not.toBeInTheDocument();
  });

  it('navigates to form view when Add Task button is clicked', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    await user.click(screen.getByRole('button', { name: /add task/i }));

    expect(screen.getByTestId('add-task-form')).toBeInTheDocument();
    expect(screen.getByText(/back to task list/i)).toBeInTheDocument();
    expect(screen.queryByTestId('task-list-view')).not.toBeInTheDocument();
  });

  it('navigates to details view when a task is clicked', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    await user.click(screen.getByText('Mock Task'));

    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();
    expect(screen.getByText(/back to task list/i)).toBeInTheDocument();
    expect(screen.queryByTestId('task-list-view')).not.toBeInTheDocument();
  });

  it('navigates back to list view from details', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    // Go to details
    await user.click(screen.getByText('Mock Task'));
    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();

    // Go back via back button in the workspace header
    await user.click(screen.getByRole('button', { name: /back to task list/i }));

    expect(screen.getByTestId('task-list-view')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add task/i })).toBeInTheDocument();
  });

  it('navigates to edit view from details', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    // Go to details
    await user.click(screen.getByText('Mock Task'));

    // Click edit
    await user.click(screen.getByRole('button', { name: /edit/i }));

    expect(screen.getByTestId('edit-task-form')).toBeInTheDocument();
    expect(screen.getByText(/back to task details/i)).toBeInTheDocument();
  });

  it('navigates from edit back to details', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    // Go to details
    await user.click(screen.getByText('Mock Task'));

    // Go to edit
    await user.click(screen.getByRole('button', { name: /edit/i }));
    expect(screen.getByTestId('edit-task-form')).toBeInTheDocument();

    // Go back to details via workspace header back button
    await user.click(screen.getByRole('button', { name: /back to task details/i }));

    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();
  });

  it('renders the add-task-form (not edit-task-form) in create mode', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    await user.click(screen.getByRole('button', { name: /add task/i }));

    expect(screen.getByTestId('add-task-form')).toBeInTheDocument();
    expect(screen.queryByTestId('edit-task-form')).not.toBeInTheDocument();
  });

  it('returns to list when AddTaskForm calls onClose from the form view', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    await user.click(screen.getByRole('button', { name: /add task/i }));
    expect(screen.getByTestId('add-task-form')).toBeInTheDocument();

    // The mock add-task-form exposes a "Form back" button wired to onClose
    await user.click(screen.getByRole('button', { name: 'Form back' }));

    expect(screen.getByTestId('task-list-view')).toBeInTheDocument();
    expect(screen.queryByTestId('add-task-form')).not.toBeInTheDocument();
  });

  it('returns to list when TaskDetailsView calls onBack', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    await user.click(screen.getByText('Mock Task'));
    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();

    // The mock task-details-view exposes a "Details back" button wired to onBack
    await user.click(screen.getByRole('button', { name: 'Details back' }));

    expect(screen.getByTestId('task-list-view')).toBeInTheDocument();
    expect(screen.queryByTestId('task-details-view')).not.toBeInTheDocument();
  });

  it('returns to details when the edit form calls onClose', async () => {
    const user = userEvent.setup();

    render(<TaskListWorkspace {...(defaultProps as any)} />);

    // Navigate to edit: list -> details -> edit
    await user.click(screen.getByText('Mock Task'));
    await user.click(screen.getByRole('button', { name: /edit/i }));
    expect(screen.getByTestId('edit-task-form')).toBeInTheDocument();

    // The mock add-task-form exposes a "Form back" button wired to onClose;
    // in edit mode the workspace's handleEditComplete returns to the details view
    await user.click(screen.getByRole('button', { name: 'Form back' }));

    expect(screen.getByTestId('task-details-view')).toBeInTheDocument();
    expect(screen.queryByTestId('edit-task-form')).not.toBeInTheDocument();
  });
});
