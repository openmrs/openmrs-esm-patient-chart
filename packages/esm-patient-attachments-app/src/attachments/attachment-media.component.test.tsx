import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type Attachment } from '@openmrs/esm-framework';
import AttachmentMedia from './attachment-media.component';

const baseAttachment: Attachment = {
  id: 'attachment-1',
  src: 'data:image/png;base64,iVBORw0KGgo=',
  filename: 'patient-scan.png',
  dateTime: '2026-09-18T10:00:00.000+0000',
  bytesMimeType: 'image/png',
  bytesContentFamily: 'IMAGE',
};

describe('AttachmentMedia', () => {
  it('renders an image with description as alt text and applies imageClassName', () => {
    const attachment: Attachment = {
      ...baseAttachment,
      description: 'Chest X-ray scan',
    };

    render(<AttachmentMedia attachment={attachment} imageClassName="custom-image-class" />);

    const image = screen.getByRole('img', { name: 'Chest X-ray scan' });
    expect(image).toHaveAttribute('src', attachment.src);
    expect(image).toHaveAttribute('alt', 'Chest X-ray scan');
    expect(image).toHaveClass('custom-image-class');
  });

  it.each([undefined, ''])('falls back to filename for image alt text when description is %p', (description) => {
    const attachment: Attachment = {
      ...baseAttachment,
      description,
    };

    render(<AttachmentMedia attachment={attachment} />);

    const image = screen.getByRole('img', { name: attachment.filename });
    expect(image).toHaveAttribute('src', attachment.src);
    expect(image).toHaveAttribute('alt', attachment.filename);
    expect(image).not.toHaveAttribute('class');
  });

  it('renders an iframe for a PDF attachment with title, src, and pdfClassName', () => {
    const attachment: Attachment = {
      ...baseAttachment,
      src: 'data:application/pdf;base64,JVBERi0xLjQK',
      filename: 'consent-form.pdf',
      bytesMimeType: 'application/pdf',
      bytesContentFamily: 'PDF',
    };

    render(<AttachmentMedia attachment={attachment} pdfClassName="custom-pdf-class" />);

    const iframe = screen.getByTitle('consent-form.pdf');
    expect(iframe).toBeInstanceOf(HTMLIFrameElement);
    expect(iframe).toHaveAttribute('src', attachment.src);
    expect(iframe).toHaveAttribute('title', 'consent-form.pdf');
    expect(iframe).toHaveClass('custom-pdf-class');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it.each([
    { bytesContentFamily: 'OTHER', bytesMimeType: 'application/msword', filename: 'notes.docx' },
    { bytesContentFamily: 'TEXT', bytesMimeType: 'text/plain', filename: 'notes.txt' },
  ])(
    'renders fallback text and a safe external link for $bytesContentFamily attachments',
    ({ bytesContentFamily, bytesMimeType, filename }) => {
      const attachment: Attachment = {
        ...baseAttachment,
        src: '/openmrs/ws/rest/v1/attachment/attachment-1/bytes',
        filename,
        bytesMimeType,
        bytesContentFamily,
      };

      render(<AttachmentMedia attachment={attachment} />);

      expect(screen.getByText(/No preview is available for this file\./)).toBeInTheDocument();
      const openFileLink = screen.getByRole('link', { name: 'Open file' });
      expect(openFileLink).toHaveAttribute('href', attachment.src);
      expect(openFileLink).toHaveAttribute('target', '_blank');
      expect(openFileLink).toHaveAttribute('rel', 'noopener noreferrer');
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(screen.queryByTitle(filename)).not.toBeInTheDocument();
    },
  );
});
