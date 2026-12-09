import { createFile } from '../data/mockData';
import { getFileType, validateFiles } from '../utils';
import { uploadFileToBackend } from '../services/apiService';
import { getPdfPageCount } from './pdf';

export async function prepareSelectedFiles(fileList) {
  const { valid, errors } = validateFiles(Array.from(fileList || []));
  const files = await Promise.all(valid.map(async (file) => {
    const type = getFileType(file);
    let pages = 1;
    if (type === 'document' && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) {
      try { pages = await getPdfPageCount(file); } catch { pages = 1; }
    }
    return createFile({
      name: file.name,
      type,
      size: file.size,
      pages,
      preview: type === 'photo' ? URL.createObjectURL(file) : null,
      sourceFile: file,
    });
  }));
   return { files, errors };
}
  /**
 * Prepare selected files and upload documents immediately.
 * Photos remain local (`configured: false`) until cropped and exported as an A4 PDF sheet.
 */
export async function prepareAndUploadFiles(fileList) {
  const result = await prepareSelectedFiles(fileList);
  const errors = [...result.errors];
  const files = [];
  for (const file of result.files) {
    try {
      if (file.type === 'photo') {
        files.push({
          ...file,
          backendFileId: null,
          backendFileStatus: null,
          backendValidation: null,
          backendAnalysis: null,
          configured: false,
        });
        continue;
      }
      const backendFile = await uploadFileToBackend(file.sourceFile);
      files.push({
        ...file,
        backendFileId: backendFile.id,
        backendFileStatus: backendFile.status,
        backendValidation: backendFile.validation,
        backendAnalysis: backendFile.analysis,
        pages: Number(backendFile.analysis?.pageCount) || file.pages,
        configured: true,
      });
    } catch (uploadError) {
      errors.push(uploadError?.message || `Could not upload ${file.name}.`);
    }
  }
  return { files, errors };
}
