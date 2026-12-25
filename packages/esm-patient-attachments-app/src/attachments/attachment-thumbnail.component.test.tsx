import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AttachmentThumbnail from './attachment-thumbnail.component';

vi.mock('@carbon/react/icons', () => ({
  DocumentPdf: ({ size }: { size?: number }) => (
    <svg aria-hidden="true" data-testid="document-pdf-icon" height={size} width={size} />
  ),
  DocumentUnknown: ({ size }: { size?: number }) => (
    <svg aria-hidden="true" data-testid="document-unknown-icon" height={size} width={size} />
  ),
}));

const baseImageProps = {
  src: 'data:image/png;base64,iVBORw0KGgo=',
  title: 'Chest X-ray',
  style: { width: '100px', height: '80px' },
};

const baseItem = {
  id: 'attachment-1',
  dateTime: '2026-09-18T10:00:00.000+0000',
  bytesMimeType: 'image/png',
  bytesContentFamily: 'IMAGE',
};

describe('AttachmentThumbnail', () => {
  it('renders an image thumbnail with src, alt, inline style, and triggers onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(<AttachmentThumbnail imageProps={{ ...baseImageProps, onClick }} item={baseItem} />);

    const button = screen.getByRole('button', { name: baseImageProps.title });
    const image = screen.getByRole('img', { name: baseImageProps.title });

    expect(button).toHaveAttribute('tabindex', '0');
    expect(image).toHaveAttribute('src', baseImageProps.src);
    expect(image).toHaveAttribute('alt', baseImageProps.title);
    expect(image).toHaveStyle(baseImageProps.style);
    expect(screen.queryByTestId('document-pdf-icon')).not.toBeInTheDocument();
    expect(screen.queryByTestId('document-unknown-icon')).not.toBeInTheDocument();

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a PDF thumbnail button without an image and triggers onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <AttachmentThumbnail
        imageProps={{ ...baseImageProps, title: 'consent.pdf', onClick }}
        item={{ ...baseItem, bytesMimeType: 'application/pdf', bytesContentFamily: 'PDF' }}
      />,
    );

    const button = screen.getByRole('button');
    const pdfIcon = screen.getByTestId('document-pdf-icon');

    expect(button).toHaveAttribute('tabindex', '0');
    expect(pdfIcon).toHaveAttribute('width', '24');
    expect(pdfIcon).toHaveAttribute('height', '24');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByTestId('document-unknown-icon')).not.toBeInTheDocument();

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each([
    { bytesContentFamily: 'OTHER', bytesMimeType: 'application/msword', title: 'notes.docx' },
    { bytesContentFamily: 'TEXT', bytesMimeType: 'text/plain', title: 'notes.txt' },
  ])(
    'renders an unknown-document thumbnail button for $bytesContentFamily and triggers onClick',
    async ({ bytesContentFamily, bytesMimeType, title }) => {
      const user = userEvent.setup();
      const onClick = vi.fn();

      render(
        <AttachmentThumbnail
          imageProps={{ ...baseImageProps, title, onClick }}
          item={{ ...baseItem, bytesMimeType, bytesContentFamily }}
        />,
      );

      const button = screen.getByRole('button');
      const unknownIcon = screen.getByTestId('document-unknown-icon');

      expect(button).toHaveAttribute('tabindex', '0');
      expect(unknownIcon).toHaveAttribute('width', '24');
      expect(unknownIcon).toHaveAttribute('height', '24');
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(screen.queryByTestId('document-pdf-icon')).not.toBeInTheDocument();

      await user.click(button);
      expect(onClick).toHaveBeenCalledTimes(1);
    },
  );

  it('handles clicks safely when onClick is not provided', async () => {
    const user = userEvent.setup();

    render(<AttachmentThumbnail imageProps={baseImageProps} item={baseItem} />);

    await expect(user.click(screen.getByRole('button', { name: baseImageProps.title }))).resolves.toBeUndefined();
  });
});
