"use client"

import React from 'react';
import type { DataBucket } from '../types/dataBucket';

interface DataBucketPanelProps {
  buckets: DataBucket[];
  activeBucketId: string | null;
  onBucketClick: (bucketId: string) => void;
  onBucketDelete: (bucketId: string) => void;
  onBucketPause: (bucketId: string) => void;
  onBucketResume: (bucketId: string) => void;
  onBucketRename: (bucketId: string, newName: string) => void;
}

export const DataBucketPanel: React.FC<DataBucketPanelProps> = ({
  buckets,
  activeBucketId,
  onBucketClick,
  onBucketDelete,
  onBucketPause,
  onBucketResume,
  onBucketRename
}) => {
  const [editingBucketId, setEditingBucketId] = React.useState<string | null>(null);
  const [editingName, setEditingName] = React.useState('');

  const handleRenameStart = (bucket: DataBucket) => {
    setEditingBucketId(bucket.id);
    setEditingName(bucket.name);
  };

  const handleRenameComplete = () => {
    if (editingBucketId && editingName.trim()) {
      onBucketRename(editingBucketId, editingName.trim());
    }
    setEditingBucketId(null);
    setEditingName('');
  };

  const handleRenameCancel = () => {
    setEditingBucketId(null);
    setEditingName('');
  };

  if (buckets.length === 0) return null;

  return (
    <div className="absolute bottom-4 left-4 z-10 bg-white dark:bg-gray-800 rounded-lg shadow-lg p-3 max-w-xs">
      <h3 className="text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
        데이터 영역 ({buckets.length}개)
      </h3>
      
      <div className="space-y-2 max-h-64 overflow-y-auto">
        {buckets.map((bucket) => (
          <div
            key={bucket.id}
            className={`
              p-3 rounded-lg border-2 cursor-pointer transition-all
              ${activeBucketId === bucket.id 
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' 
                : 'border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500'
              }
            `}
            onClick={() => onBucketClick(bucket.id)}
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div 
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: bucket.color }}
                />
                {editingBucketId === bucket.id ? (
                  <input
                    type="text"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameComplete();
                      if (e.key === 'Escape') handleRenameCancel();
                    }}
                    onBlur={handleRenameComplete}
                    onClick={(e) => e.stopPropagation()}
                    className="px-1 py-0 text-sm font-medium border rounded dark:bg-gray-700"
                    autoFocus
                  />
                ) : (
                  <span 
                    className="text-sm font-medium text-gray-900 dark:text-white cursor-text"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleRenameStart(bucket);
                    }}
                  >
                    {bucket.name}
                  </span>
                )}
              </div>
              
              <div className="flex items-center gap-1">
                {bucket.status === 'loading' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onBucketPause(bucket.id);
                    }}
                    className="p-1 text-orange-600 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
                    title="일시정지"
                  >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                    </svg>
                  </button>
                )}
                {bucket.status === 'paused' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onBucketResume(bucket.id);
                    }}
                    className="p-1 text-green-600 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300"
                    title="재개"
                  >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`"${bucket.name}" 영역을 삭제하시겠습니까?`)) {
                      onBucketDelete(bucket.id);
                    }
                  }}
                  className="p-1 text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                  title="영역 삭제"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            </div>

            {/* 정보 */}
            <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
              <div>중심: {bucket.center.latitude.toFixed(4)}, {bucket.center.longitude.toFixed(4)}</div>
              <div>반경: {bucket.radiusKm}km</div>
              
              {/* 상태별 표시 */}
              {bucket.status === 'loading' && (
                <>
                  <div className="text-blue-600 dark:text-blue-400">
                    {bucket.loadingProgress.status}
                  </div>
                  {bucket.loadingProgress.currentCount > 0 && (
                    <>
                      <div>
                        {bucket.loadingProgress.currentCount.toLocaleString()}건
                        {bucket.loadingProgress.isEstimating && 
                          ` / ~${bucket.loadingProgress.estimatedTotal.toLocaleString()}건`
                        }
                      </div>
                      <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-1.5 mt-1">
                        <div 
                          className="bg-blue-500 h-1.5 rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              (bucket.loadingProgress.currentCount / bucket.loadingProgress.estimatedTotal) * 100, 
                              100
                            )}%`
                          }}
                        />
                      </div>
                    </>
                  )}
                </>
              )}
              
              {bucket.status === 'completed' && (
                <div className="text-green-600 dark:text-green-400">
                  완료: {bucket.data.length.toLocaleString()}건
                </div>
              )}
              
              {bucket.status === 'error' && (
                <div className="text-red-600 dark:text-red-400">
                  오류: {bucket.error}
                </div>
              )}
              
              {bucket.status === 'cancelled' && (
                <div className="text-gray-500">
                  취소됨
                </div>
              )}
              
              {bucket.status === 'paused' && (
                <>
                  <div className="text-orange-600 dark:text-orange-400">
                    일시정지 ({bucket.loadingProgress.currentCount.toLocaleString()}건)
                  </div>
                  <div className="text-xs text-gray-500">
                    클릭하여 재개
                  </div>
                </>
              )}
              
              {bucket.status === 'pending' && (
                <>
                  <div className="text-blue-600 dark:text-blue-400">
                    대기 중{bucket.queuePosition ? ` (${bucket.queuePosition}번째)` : ''}
                  </div>
                  <div className="text-xs text-gray-500">
                    로딩 대기 중
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      
      <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-600 text-xs text-gray-500 dark:text-gray-400">
        더블클릭으로 이름 변경
      </div>
    </div>
  );
};