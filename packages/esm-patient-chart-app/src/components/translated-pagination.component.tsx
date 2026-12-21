import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination } from '@carbon/react';

type TranslatedPaginationProps = React.ComponentProps<typeof Pagination>;

/**
 * Carbon's `Pagination` with its visible texts translated. Carbon otherwise renders its own English
 * defaults ("Items per page:", "1–10 of 25 items", "of 3 pages") whatever the session locale is.
 */
const TranslatedPagination: React.FC<TranslatedPaginationProps> = (props) => {
  const { t } = useTranslation();

  return (
    <Pagination
      backwardText={t('previousPage', 'Previous page')}
      forwardText={t('nextPage', 'Next page')}
      itemsPerPageText={t('itemsPerPage', 'Items per page:')}
      itemRangeText={(min, max, total) =>
        t('paginationItemRange', '{{min}}–{{max}} of {{count}} items', { min, max, count: total })
      }
      pageRangeText={(_current, total) => t('paginationPageText', 'of {{count}} pages', { count: total })}
      {...props}
    />
  );
};

export default TranslatedPagination;
