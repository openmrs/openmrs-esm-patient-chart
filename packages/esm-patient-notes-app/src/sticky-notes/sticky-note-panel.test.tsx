import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { showModal, userHasAccess, useSession } from '@openmrs/esm-framework';
import { mockSessionDataResponse, mockStickyNote } from '__mocks__';
import { mockPatient } from 'tools';
import StickyNotePanel from './sticky-note-panel.component';

const mockShowModal = showModal as Mock;
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);

describe('StickyNotePanel', () => {
  const patientUuid = mockPatient.id;
  const onClose = vi.fn();
  const mutate = vi.fn();

  const defaultProps = {
    error: undefined,
    isLoading: false,
    mutate,
    onClose,
    patientUuid,
  };

  beforeEach(() => {
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
    mockUserHasAccess.mockReturnValue(true);
  });

  it('shows a skeleton while loading', () => {
    render(<StickyNotePanel {...defaultProps} isLoading={true} note={undefined} />);

    expect(screen.queryByText(/simple notes/i)).not.toBeInTheDocument();
  });

  it('shows an inline error with a retry button when the fetch fails', async () => {
    const user = userEvent.setup();
    render(<StickyNotePanel {...defaultProps} error={new Error('Failed')} note={undefined} />);

    expect(screen.getByText(/couldn't load sticky note/i)).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: /retry/i });
    await user.click(retry);
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when no note exists and not loading', () => {
    const { container } = render(<StickyNotePanel {...defaultProps} note={undefined} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders note text with creator and date metadata', () => {
    render(<StickyNotePanel {...defaultProps} note={mockStickyNote} />);

    expect(screen.getByText(/simple notes/i)).toBeInTheDocument();
    expect(screen.getByText(/Dr\. Ray Romano/)).toBeInTheDocument();
  });

  it('opens the edit modal when the edit icon is clicked', async () => {
    const user = userEvent.setup();

    render(<StickyNotePanel {...defaultProps} note={mockStickyNote} />);

    await user.click(screen.getByRole('button', { name: /edit sticky note/i }));

    expect(mockShowModal).toHaveBeenCalledWith(
      'sticky-note-modal',
      expect.objectContaining({ existingNote: mockStickyNote, mutate, patientUuid }),
    );
  });

  it('shows the edit and delete buttons for users with the Edit Observations privilege', () => {
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Edit Observations');

    render(<StickyNotePanel {...defaultProps} note={mockStickyNote} />);

    expect(screen.getByRole('button', { name: /edit sticky note/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete sticky note/i })).toBeInTheDocument();
  });

  it('shows the note without edit and delete buttons for users without the Edit Observations privilege', () => {
    mockUserHasAccess.mockImplementation((privilege) => privilege !== 'Edit Observations');

    render(<StickyNotePanel {...defaultProps} note={mockStickyNote} />);

    expect(screen.getByText(/simple notes/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit sticky note/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete sticky note/i })).not.toBeInTheDocument();
  });
});
