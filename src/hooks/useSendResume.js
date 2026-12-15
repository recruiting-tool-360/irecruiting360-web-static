import { unref, computed, getCurrentInstance } from 'vue';
import { useStore } from 'vuex';
import { mergeBase64ToFile } from 'src/pluginSrc/channels/ImageChannel';
import { bossDomGenerator } from 'src/hooks/bossDomGenerator';
import { zhiLianDomGenerator } from 'src/hooks/zhiLianDomGenerator';
import { job51DomGenerator } from 'src/hooks/job51DomGenerator';
import {getChannelUrl} from "src/pluginSrc/util/ChannelUrlUtil";
import { zhiLianFindJobDetail } from 'src/pluginSrc/channels/ZhiLianJobInfoManager.js';
import { getResumeFileConfig, shouldGenerateHtml } from 'src/config/resumeFileConfig.js';
import { minifyHtml, getCompressionInfo, lightMinify, deepMinify } from 'src/utils/htmlMinifier.js';
import { formatName } from 'src/util/index.js';
import {
  maskLogIdentifier,
  summarizeErrorForLog
} from "src/util/logRedaction";

/**
 * 将HTML字符串转换为HTML文件
 * @param {string} htmlContent - HTML内容
 * @param {string} fileName - 文件名
 * @returns {File} HTML文件对象
 */
function createHtmlFile(htmlContent, fileName, cssContent) {
  const config = getResumeFileConfig();
  
  // 创建完整的HTML文档结构
  let fullHtmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${fileName.replace('.html', '')}</title>
    <style>
        ${cssContent}
        ${config.html.includePrintStyles ? `
        @media print {
            body { 
                background: white !important; 
                -webkit-print-color-adjust: exact;
            }
            .resume-container { 
                box-shadow: none !important;
                max-width: none !important;
                margin: 0 !important;
                border-radius: 0 !important;
            }
        }` : ''}
    </style>
</head>
<body>
    <div class="resume-container">
        ${htmlContent}
    </div>
</body>
</html>`;

  // 根据配置应用HTML压缩
  if (config.html.minify) {
    const originalSize = fullHtmlContent.length;
    console.log('开始压缩HTML...', { 
      fileName: 'resume.html',
      originalSize: `${originalSize} 字符`,
      minifyLevel: config.html.minifyLevel || 'standard'
    });

    // 根据压缩级别选择压缩方式
    switch (config.html.minifyLevel) {
      case 'light':
        fullHtmlContent = lightMinify(fullHtmlContent);
        break;
      case 'deep':
        fullHtmlContent = deepMinify(fullHtmlContent);
        break;
      default:
        // 标准压缩
        fullHtmlContent = minifyHtml(fullHtmlContent, {
          removeComments: true,
          removeRedundantWhitespace: true,
          preserveLineBreaks: false,
          collapseWhitespace: true,
          removeEmptyLines: true,
          trimLines: true,
          preservePreTags: true
        });
    }

    // 输出压缩信息
    const compressionInfo = getCompressionInfo(
      `<!DOCTYPE html><html><head></head><body>${htmlContent}</body></html>`, 
      fullHtmlContent
    );
    
    console.log('HTML压缩完成:', {
      ...compressionInfo,
      compressionLevel: config.html.minifyLevel || 'standard'
    });
  }

  console.log('生成HTML文件:', { 
    extension: '.html',
    htmlBytes: fullHtmlContent.length,
    cssBytes: String(cssContent || '').length,
    finalSize: `${fullHtmlContent.length} 字符`,
    compressed: config.html.minify 
  });
  
  const blob = new Blob([fullHtmlContent], { type: 'text/html;charset=utf-8' });
  return new File([blob], fileName, { type: 'text/html' });
}

/**
 * 用于发送简历信息到父页面的 hook
 * @param {string} messageType - 要发送的消息类型
 * @param {Object} options - 配置选项（可选，将使用全局配置）
 * @returns {Function} sendResume
 */
export function useSendResume(messageType = 'resumeList', options = {}) {
  if (typeof messageType !== 'string') {
    throw new Error('messageType 必须为字符串类型');
  }
  
  // 使用全局配置，但允许通过options覆盖
  const config = getResumeFileConfig();
  const useHtmlFile = options.useHtmlFile !== undefined ? options.useHtmlFile : shouldGenerateHtml();
  
  const { proxy } = getCurrentInstance();

  // 解构修复后的函数
  const [bossResumeGenerateHtmlFiles, bossCssContent] = bossDomGenerator();
  const [zhiLianResumeGenerateHtmlFiles, zhiLianCssContent] = zhiLianDomGenerator();
  const [job51ResumeGenerateHtmlFiles, job51CssContent] = job51DomGenerator();

  const store = useStore();

  const getLatestPositionId = computed(() => store.getters.getLatestPositionId ?? '');

  const channelsEnum = {
    "boss直聘": "BOSS直聘",
    "猎聘": "猎聘",
    "前程无忧": "前程无忧",
    "智联招聘": "智联招聘",
  }

  const logIhrAction = (stage, details = {}) => {
    console.info(`[IHR Action][useSendResume] ${stage}`, details);
  };
  
  /**
   * 发送简历信息到父页面
   * @param {Array|string} ids - 简历ID数组或单个ID
   * @param {Object} extraParams - 额外参数对象
   * @returns {Promise}
   */
  const sendResume = async (res, extraParams = {}) => {
    const iframeMessenger = proxy?.$iframeMessenger;
    logIhrAction("prepare:start", {
      messageType,
      action: extraParams.action || "",
      sourceCount: Object.keys(res || {}).length,
      positionId: extraParams.positionId || unref(getLatestPositionId) || "",
      directFileId: extraParams.directFileId === true,
      talentPoolIds: extraParams.talentPoolIds || []
    });
    if (!iframeMessenger) {
      logIhrAction("prepare:error", { reason: "iframeMessenger 未初始化" });
      throw new Error('iframeMessenger 未初始化');
    }
    console.log('待发送简历摘要:', {
      resultCount: Object.keys(res || {}).length
    });
    console.log('当前文件生成配置:', { useHtmlFile, fileType: config.fileType });
    
    let results = [];
    if(Object.entries(res).length > 0) {
      // 遍历 res 对象
      for (const [id, obj] of Object.entries(res)) {
        const { base64, htmlContent, fileId, fileType, channel, name, gender, ...args } = obj
        const localResumeId =
          obj.localResumeId || obj.resumeBlindId || obj._raw?.resumeBlindId || id;

        if (fileId) {
          results.push({
            id,
            fileId,
            channel: channelsEnum[channel] || channel,
            link: obj.link || obj.url || obj.originalResumeUrlInfo?.url || '',
            type: obj.type || 'normal',
            localResumeId
          });
          continue;
        }
        
        let file;
        const baseFileName = `${channel}-${formatName({ name, gender })}`;
        
        if (fileType === 'html' && htmlContent) {
          // 处理HTML文件
          const fileName = `${baseFileName}.html`;
          console.log('创建HTML文件:', { localResumeId: maskLogIdentifier(localResumeId) });
          file = createHtmlFile(
            htmlContent, 
            fileName, 
            channel === 'boss直聘' ? bossCssContent : 
              channel === '智联招聘' ? zhiLianCssContent : 
              channel === '前程无忧' ? job51CssContent : ''
          );
        } else if (base64) {
          // 处理图片文件（原有逻辑）
          const base64Array = Array.isArray(base64) ? base64 : JSON.parse(base64);
          console.log('图片分片摘要:', { sliceCount: base64Array.length });
          
          const fileName = `${baseFileName}.${config.image.format}`;
          console.log('创建图片文件:', { localResumeId: maskLogIdentifier(localResumeId) });
          
          // 调用合并函数
          file = await mergeBase64ToFile(base64Array, fileName);
        } else {
          console.warn('无效的文件数据:', {
            localResumeId: maskLogIdentifier(localResumeId),
            fields: Object.keys(obj || {}).slice(0, 20)
          });
          continue;
        }

        results.push({
          id,
          file,
          channel: channelsEnum[channel],
          fileType: fileType || 'image',
          localResumeId,
          ...args,
        });
      }
    }

    const payload = {
      positionId: unref(getLatestPositionId),
      resumeFile: results,
      fileConfig: {
        type: useHtmlFile ? 'html' : 'image',
        count: results.length
      },
      ...extraParams
    };

    console.log('发送简历数据:', {
      positionId: maskLogIdentifier(payload.positionId),
      fileType: payload.fileConfig?.type,
      resumeCount: payload.resumeFile.length,
      action: payload.action || '',
      directFileId: payload.directFileId === true,
      talentPoolCount: Array.isArray(payload.talentPoolIds)
        ? payload.talentPoolIds.length
        : 0
    });
    logIhrAction("transport:post", {
      messageType,
      action: payload.action || "",
      resumeCount: payload.resumeFile.length,
      positionId: payload.positionId || "",
      directFileId: payload.directFileId === true,
      talentPoolIds: payload.talentPoolIds || [],
      resumeItems: payload.resumeFile.map((item) => ({
        id: item.id,
        channel: item.channel,
        hasFile: !!item.file,
        hasFileId: !!item.fileId,
        type: item.type || "normal"
      }))
    });
    try {
      const response = await iframeMessenger.post(messageType, payload);
      logIhrAction("transport:response", {
        action: payload.action || "",
        hasResponse: !!response,
        success: response?.data?.success ?? response?.success,
        code: response?.data?.code ?? response?.code,
        errorCode: response?.data?.errorCode ?? response?.errorCode,
        message: response?.data?.message ?? response?.message
      });
      return response;
    } catch (error) {
      logIhrAction("transport:error", {
        action: payload.action || "",
        error: summarizeErrorForLog(error)
      });
      throw error;
    }
  };

  const sendDirectResume = async (resumes, extraParams = {}) => {
    const list = Array.isArray(resumes) ? resumes : [resumes];
    logIhrAction("direct:start", {
      action: extraParams.action || "",
      count: list.length,
      positionId: extraParams.positionId || unref(getLatestPositionId) || "",
      talentPoolIds: extraParams.talentPoolIds || []
    });
    const resumeMap = {};
    for (const resume of list) {
      const id =
        resume?.taskResumeId ||
        resume?.taskResumeID ||
        resume?._raw?.taskResumeId ||
        resume?._raw?.taskResumeID;
      const fileId =
        resume?.fileId ||
        resume?.resumeFileId ||
        resume?.resumeFile?.fileId ||
        resume?.resumeInfo?.fileId;
      const localResumeId =
        resume?.resumeBlindId || resume?.id || resume?._raw?.resumeBlindId;
      if (!id) {
        const error = new Error(`候选人缺少 taskResumeId：${localResumeId || 'unknown'}`);
        error.code = 'RESUME_TASK_ID_NOT_FOUND';
        throw error;
      }
      if (!fileId) {
        logIhrAction("direct:invalid-resume", {
          action: extraParams.action || "",
          resumeId: maskLogIdentifier(localResumeId),
          taskResumeId: maskLogIdentifier(id),
          channel: resume?.channel || "",
          hasFileId: !!fileId
        });
        throw new Error(`候选人缺少 fileId：${localResumeId || id}`);
      }
      let link = resume.link || resume.url || resume.originalResumeUrlInfo?.url || '';
      if (!link) {
        try {
          link = getChannelUrl(resume) || '';
        } catch {
          link = '';
        }
      }
      resumeMap[id] = {
        fileId,
        channel: resume.channel,
        link,
        type: resume.type || 'normal',
        localResumeId
      };
      logIhrAction("direct:resume", {
        action: extraParams.action || "",
        resumeId: maskLogIdentifier(localResumeId),
        taskResumeId: maskLogIdentifier(id),
        fileId: maskLogIdentifier(fileId),
        channel: resume.channel,
        type: resume.type || 'normal',
        hasLink: !!link
      });
    }
    logIhrAction("direct:ready", {
      action: extraParams.action || "",
      preparedCount: Object.keys(resumeMap).length
    });
    return sendResume(resumeMap, {
      ...extraParams,
      directFileId: true
    });
  };


  /**
   * 处理简历，主要功能是过滤出boss渠道和其他渠道。
   * boss渠道本地生成简历，其他渠道插件获取简历（智联做特殊处理。查看当前是否有查看简历次数）
   * @param {*} allResume 
   * @param {*} isSingle 是否是单个导入查询相似简历
   */
  const handleResume = async (allResume, isSingle) => {
    const params = await Promise.all(allResume.map(async (resume) => {
      const url = getChannelUrl(resume);
      const { id, name, channel, type, gender, originalResumeUrlInfo, isMaster } = resume;
      return { url, id, channel, type, name, gender, originalResumeUrlInfo, isMaster };
    }));

    console.log('简历处理参数摘要:', params.map((item) => ({
      resumeId: maskLogIdentifier(item.id),
      channel: item.channel,
      type: item.type,
      hasOriginalUrl: !!item.originalResumeUrlInfo?.url
    })));
    console.log('处理简历配置:', { useHtmlFile, fileType: config.fileType });

    let zlCount = 0;
    let zlMasterDel = false;
    
    // 分别收集不同渠道的参数
    const bossParams = [];
    const zhiLianParams = [];
    const job51Params = [];

    // 正确处理异步操作
    for (const param of params) {
      if(param.channel === 'boss直聘') {
        bossParams.push(param);
      } else if(param.channel === '智联招聘') {
        // 检查智联招聘简历是否可以查看
        const result = await zhiLianFindJobDetail(param);
        if(!result) {
          zlCount++;
          if(param?.isMaster) {
            zlMasterDel = true;
          }
        } else {
          zhiLianParams.push(param);
        }
      } else if(param.channel === '前程无忧') {
        job51Params.push(param);
      }
    }

    console.log('渠道分组结果:', { 
      boss: bossParams.length, 
      zhiLian: zhiLianParams.length, 
      job51: job51Params.length,
      zlCount 
    });
      
    // 单个操作处理智联逻辑，智联简历无次数后会过滤掉，防止过滤的是isMaster=true，添加保底
    if(isSingle && zlMasterDel) {
      if(zhiLianParams?.length > 0) {
        zhiLianParams[0].isMaster = true
      } else if(bossParams?.length > 0) {
        bossParams[0].isMaster = true
      } else if(job51Params?.length > 0) {
        job51Params[0].isMaster = true
      }
    }

    // 任一渠道生成失败时直接中断，避免上传错误简历并继续保存分配职位/人才库。
    const [bossRes, zhiLianRes, job51Res] = await Promise.all([
      bossParams?.length > 0
        ? bossResumeGenerateHtmlFiles(bossParams, isSingle)
        : Promise.resolve({}),
      zhiLianParams?.length > 0
        ? zhiLianResumeGenerateHtmlFiles(zhiLianParams, isSingle)
        : Promise.resolve({}),
      job51Params?.length > 0
        ? job51ResumeGenerateHtmlFiles(job51Params, isSingle)
        : Promise.resolve({})
    ]);
      
    console.log('各渠道处理结果:', {
      bossRes: Object.keys(bossRes).length,
      zhiLianRes: Object.keys(zhiLianRes).length,
      job51Res: Object.keys(job51Res).length
    });

    return {
      data: Object.assign(bossRes, zhiLianRes, job51Res),
      filterZhiLianCount: zlCount
    }
  }

  return { sendResume, sendDirectResume, handleResume };
}
