import type { ApiResponse, ArchiveAudit } from '../../types';
import { fetchApi } from './core';

/** How many indexed blobs have been looked up in the blob archive, and which it lacks. */
export async function getArchiveAudit(network?: string): Promise<ArchiveAudit> {
    const response = await fetchApi<ApiResponse<ArchiveAudit>>('/archive/audit', network);
    return response.data;
}
