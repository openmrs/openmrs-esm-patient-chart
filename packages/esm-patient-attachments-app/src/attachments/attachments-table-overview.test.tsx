import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type AttachmentTableData } from '../utils';
import AttachmentsTableOverview from './attachments-table-overview.component';

const createAttachment = (id: string, filename: string, dateTimeValue: string): AttachmentTableData => ({
  id,
  src: `/attachments/${id}`,
  filename,
  dateTime: dateTimeValue,
  dateTimeValue,
  bytesMimeType: 'image/png',
  bytesContentFamily: 'IMAGE',
});

// Deliberately out of chronological order
const attachments = [
  createAttachment('2', 'middle-upload', '2026-05-15T10:00:00.000+0000'),
  createAttachment('1', 'oldest-upload', '2026-01-10T10:00:00.000+0000'),
  createAttachment('3', 'newest-upload', '2026-11-20T10:00:00.000+0000'),
];

describe('AttachmentsTableOverview', () => {
  it('sorts by date uploaded in the direction shown by the header sort arrow', async () => {
    const user = userEvent.setup();

    render(
      <AttachmentsTableOverview
        attachments={attachments}
        isLoading={false}
        onDeleteAttachment={vi.fn()}
        onOpenAttachment={vi.fn()}
      />,
    );

    const dateUploadedHeader = screen.getByRole('columnheader', { name: /date uploaded/i });
    const sortButton = screen.getByRole('button', { name: /date uploaded/i });
    const fileNames = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[0].textContent);

    expect(fileNames()).toEqual(['middle-upload', 'oldest-upload', 'newest-upload']);

    await user.click(sortButton);
    expect(dateUploadedHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(fileNames()).toEqual(['oldest-upload', 'middle-upload', 'newest-upload']);

    await user.click(sortButton);
    expect(dateUploadedHeader).toHaveAttribute('aria-sort', 'descending');
    expect(fileNames()).toEqual(['newest-upload', 'middle-upload', 'oldest-upload']);

    await user.click(sortButton);
    expect(dateUploadedHeader).toHaveAttribute('aria-sort', 'none');
    expect(fileNames()).toEqual(['middle-upload', 'oldest-upload', 'newest-upload']);
  });
});
