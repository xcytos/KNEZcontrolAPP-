import React, { useEffect } from 'react';
import { DataExplorer } from '../../data/DataExplorer';
import { useFullViewer } from '../FullViewerContext';

export const ExplorerLens: React.FC = () => {
  const { sqliteNavigateRequest, clearSqliteNavigateRequest } = useFullViewer();

  // Consume deep-links from dashboard integrity rows, then clear so a
  // re-click on the same row re-triggers navigation.
  useEffect(() => {
    if (sqliteNavigateRequest) {
      clearSqliteNavigateRequest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sqliteNavigateRequest?.ts]);

  const targetSource = sqliteNavigateRequest?.source ?? 'sqlite-browser';

  return (
    <div className="h-full">
      <DataExplorer
        initialSource={sqliteNavigateRequest ? targetSource : undefined}
        initialSqliteBrowserState={
          sqliteNavigateRequest && targetSource === 'sqlite-browser'
            ? {
                tableName: sqliteNavigateRequest.tableName,
                filter: sqliteNavigateRequest.filter,
                issueType: sqliteNavigateRequest.issueType,
              }
            : undefined
        }
        initialPostgresSearch={
          sqliteNavigateRequest && targetSource === 'postgres'
            ? sqliteNavigateRequest.filter
            : undefined
        }
      />
    </div>
  );
};
