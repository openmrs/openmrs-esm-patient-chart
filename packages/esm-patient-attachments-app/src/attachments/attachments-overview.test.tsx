import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  deleteAttachmentPermanently,
  showModal,
  showSnackbar,
  type AttachmentResponse,
  useAttachments,
} from '@openmrs/esm-framework';
import AttachmentsOverview from './attachments-overview.component';

const mockUseAttachments = vi.mocked(useAttachments);
const mockDelete = vi.mocked(deleteAttachmentPermanently);
const mockShowModal = vi.mocked(showModal);
const mockShowSnackbar = vi.mocked(showSnackbar);

const mockAttachments: Array<AttachmentResponse> = [
  {
    uuid: 'att-1',
    filename: 'xray-chest.png',
    comment: 'Chest X-ray',
    dateTime: '2026-09-01T12:00:00.000Z',
    bytesMimeType: 'image/png',
    bytesContentFamily: 'IMAGE',
  },
  {
    uuid: 'att-2',
    filename: 'lab-report.pdf',
    comment: 'Blood test',
    dateTime: '2026-09-02T12:00:00.000Z',
    bytesMimeType: 'application/pdf',
    bytesContentFamily: 'PDF',
  },
];

function renderWithAttachments(data = mockAttachments) {
  const mutate = vi.fn().mockResolvedValue(undefined);
  let modalProps: Record<string, any> | undefined;

  mockUseAttachments.mockReturnValue({ data, error: null, isLoading: false, isValidating: false, mutate });
  mockShowModal.mockImplementation((_name, props) => {
    modalProps = props;
    return vi.fn();
  });

  render(<AttachmentsOverview patientUuid="test-uuid" />);

  return {
    mutate,
    getModalProps: () => modalProps,
    user: userEvent.setup(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

it('renders a loading skeleton when attachments are loading', () => {
  mockUseAttachments.mockReturnValue({
    data: [],
    error: null,
    isLoading: true,
    isValidating: false,
    mutate: vi.fn(),
  });

  render(<AttachmentsOverview patientUuid="test-uuid" />);

  expect(screen.getByRole('progressbar')).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('renders an empty state if attachments are not available', () => {
  renderWithAttachments([]);

  expect(screen.getByText(/There are no attachments to display for this patient/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /record attachments/i })).toBeInTheDocument();
});

it('selects attachments, switches views without losing selection, and clears selection', async () => {
  const { user } = renderWithAttachments();

  expect(screen.queryByRole('button', { name: /delete selected/i })).not.toBeInTheDocument();

  await user.click(screen.getByRole('checkbox', { name: /select xray-chest/i }));
  expect(screen.getByText('1 selected')).toBeInTheDocument();

  await user.click(screen.getByRole('tab', { name: /table view/i }));
  expect(screen.getByRole('checkbox', { name: /select xray-chest/i })).toBeChecked();

  await user.click(screen.getByRole('button', { name: /select all/i }));
  expect(screen.getByText('2 selected')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /clear selection/i }));
  expect(screen.queryByRole('button', { name: /delete selected/i })).not.toBeInTheDocument();
});

it('deletes selected attachments after confirmation and skips deletion on cancel', async () => {
  mockDelete.mockResolvedValue({} as any);
  const { user, mutate, getModalProps } = renderWithAttachments();

  await user.click(screen.getByRole('checkbox', { name: /select xray-chest/i }));
  await user.click(screen.getByRole('checkbox', { name: /select lab-report/i }));
  await user.click(screen.getByRole('button', { name: /delete selected/i }));

  expect(mockShowModal).toHaveBeenCalledWith(
    'delete-attachment-modal',
    expect.objectContaining({ attachments: expect.any(Array) }),
  );

  getModalProps()?.close();
  expect(mockDelete).not.toHaveBeenCalled();

  await act(async () => {
    await getModalProps()?.onConfirmation();
  });

  await waitFor(() => {
    expect(mockDelete).toHaveBeenCalledTimes(2);
  });
  expect(mutate).toHaveBeenCalledTimes(1);
  expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
});

it('keeps only failed attachments selected on partial delete failure', async () => {
  mockDelete.mockResolvedValueOnce({} as any).mockRejectedValueOnce(new Error('Failed'));
  const { user, getModalProps } = renderWithAttachments();

  await user.click(screen.getByRole('checkbox', { name: /select xray-chest/i }));
  await user.click(screen.getByRole('checkbox', { name: /select lab-report/i }));
  await user.click(screen.getByRole('button', { name: /delete selected/i }));

  await act(async () => {
    await getModalProps()?.onConfirmation();
  });

  await waitFor(() => {
    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', subtitle: expect.stringContaining('lab-report') }),
    );
  });
  expect(screen.getByText('1 selected')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: /select lab-report/i })).toBeChecked();
});

it('keeps single-delete working in table view', async () => {
  mockDelete.mockResolvedValue({} as any);
  const { user, mutate, getModalProps } = renderWithAttachments();

  await user.click(screen.getByRole('tab', { name: /table view/i }));
  await user.click(screen.getAllByRole('button', { name: /delete/i })[0]);

  await act(async () => {
    await getModalProps()?.onConfirmation(getModalProps()?.attachment);
  });

  await waitFor(() => {
    expect(mockDelete).toHaveBeenCalledWith('att-1', expect.any(AbortController));
  });
  expect(mutate).toHaveBeenCalledTimes(1);
});
