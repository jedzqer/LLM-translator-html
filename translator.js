// 全局变量
let uploadedImages = [];
let translatedImages = [];

// 初始化
document.addEventListener('DOMContentLoaded', function() {
    loadConfig();
    setupDragAndDrop();
    setupFileInput();
});

// 配置管理
function saveConfig() {
    const config = {
        apiKey: document.getElementById('apiKey').value,
        apiBase: document.getElementById('apiBase').value,
        modelName: document.getElementById('modelName').value,
        modelPrompt: document.getElementById('modelPrompt').value,
        textBoxTransparency: document.getElementById('textBoxTransparency').value,
        backgroundDiscolorationStrength: document.getElementById('backgroundDiscolorationStrength').value,
        backgroundSampleMargin: document.getElementById('backgroundSampleMargin').value
    };

    localStorage.setItem('translatorConfig', JSON.stringify(config));
    showAlert('配置已保存到本地', 'success');
}

function loadConfig() {
    const savedConfig = localStorage.getItem('translatorConfig');
    if (savedConfig) {
        const config = JSON.parse(savedConfig);
        document.getElementById('apiKey').value = config.apiKey || '';
        document.getElementById('apiBase').value = config.apiBase || 'https://api.siliconflow.cn';
        document.getElementById('modelName').value = config.modelName || 'Qwen/Qwen2.5-VL-32B-Instruct';
        document.getElementById('modelPrompt').value = config.modelPrompt || `你是一个专业图片翻译AI。严格按以下要求处理图像：
1. 识别图中所有英文文字并翻译成中文输出
2. 为每个文字区域输出检测框坐标
3. 输出格式：每行一个JSON对象
{
  "text": "译文",
  "box": [x_min, y_min, x_max, y_max]
}

请仔细识别图片中的英语，准确翻译成中文并提供精确的边界框像素化坐标。只许回复json对象，不要注释`;
        document.getElementById('textBoxTransparency').value = config.textBoxTransparency || '180';
        document.getElementById('backgroundDiscolorationStrength').value = config.backgroundDiscolorationStrength || '40';
        document.getElementById('backgroundSampleMargin').value = config.backgroundSampleMargin || '10';
    }
}

// 拖拽上传设置
function setupDragAndDrop() {
    const uploadSection = document.getElementById('uploadSection');
    
    uploadSection.addEventListener('dragover', function(e) {
        e.preventDefault();
        uploadSection.classList.add('dragover');
    });
    
    uploadSection.addEventListener('dragleave', function(e) {
        e.preventDefault();
        uploadSection.classList.remove('dragover');
    });
    
    uploadSection.addEventListener('drop', function(e) {
        e.preventDefault();
        uploadSection.classList.remove('dragover');
        
        const files = Array.from(e.dataTransfer.files).filter(file => file.type.startsWith('image/'));
        if (files.length > 0) {
            handleFiles(files);
        }
    });
}

// 文件输入设置
function setupFileInput() {
    const fileInput = document.getElementById('fileInput');
    fileInput.addEventListener('change', function(e) {
        const files = Array.from(e.target.files);
        if (files.length > 0) {
            handleFiles(files);
        }
    });
}

// 处理文件
function handleFiles(files) {
    files.forEach(file => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const imageData = {
                id: Date.now() + Math.random(),
                name: file.name,
                originalFile: file,
                originalDataUrl: e.target.result,
                status: 'pending',
                translatedDataUrl: null,
                translatedData: null,
                error: null
            };
            
            uploadedImages.push(imageData);
            renderImagePreview();
        };
        reader.readAsDataURL(file);
    });
}

// 渲染图片预览
function renderImagePreview() {
    const previewContainer = document.getElementById('imagePreview');
    const actionButtons = document.getElementById('actionButtons');
    
    if (uploadedImages.length === 0) {
        previewContainer.innerHTML = '';
        actionButtons.style.display = 'none';
        return;
    }
    
    actionButtons.style.display = 'flex';
    
    previewContainer.innerHTML = uploadedImages.map(image => `
        <div class="image-card">
            <img src="${image.originalDataUrl}" alt="${image.name}">
            <div class="image-info">
                <div class="image-name">${image.name}</div>
                <div class="image-status status-${image.status}">
                    ${getStatusText(image.status)}
                </div>
                ${image.status === 'processing' ? `
                    <div class="progress-bar">
                        <div class="progress-fill" style="width: ${image.progress || 0}%"></div>
                    </div>
                ` : ''}
                ${image.error ? `
                    <div style="color: #dc3545; font-size: 0.85em; margin-top: 5px;">
                        ${image.error}
                    </div>
                ` : ''}
                ${image.translatedDataUrl ? `
                    <div style="margin-top: 10px;">
                        <button class="btn btn-success" style="padding: 8px 16px; font-size: 12px;" onclick="downloadImage('${image.id}')">
                            <span>⬇️</span> 下载
                        </button>
                    </div>
                ` : ''}
            </div>
        </div>
    `).join('');
    
    updateDownloadAllButton();
}

// 获取状态文本
function getStatusText(status) {
    const statusMap = {
        'pending': '⏳ 待处理',
        'processing': '🔄 处理中',
        'completed': '✅ 已完成',
        'error': '❌ 错误'
    };
    return statusMap[status] || '未知';
}

// 开始翻译
async function startTranslation() {
    const apiKey = document.getElementById('apiKey').value;
    const apiBase = document.getElementById('apiBase').value;
    
    console.log('=== 翻译任务开始 ===');
    console.log('API地址:', apiBase);
    console.log('模型名称:', document.getElementById('modelName').value);
    
    if (!apiKey || !apiBase) {
        showAlert('请先配置API密钥和API地址', 'error');
        return;
    }
    
    const pendingImages = uploadedImages.filter(img => img.status === 'pending');
    
    if (pendingImages.length === 0) {
        showAlert('没有待处理的图片', 'warning');
        return;
    }
    
    showLoading(`正在翻译 ${pendingImages.length} 张图片...`);
    
    for (let i = 0; i < pendingImages.length; i++) {
        const image = pendingImages[i];
        console.log(`处理图片 ${i + 1}/${pendingImages.length}: ${image.name}`);
        
        image.status = 'processing';
        image.progress = 0;
        renderImagePreview();
        
        try {
            showLoading(`正在翻译图片 ${i + 1}/${pendingImages.length}: ${image.name}`);
            
            // 调用API进行翻译
            const translatedData = await translateImage(image, apiKey, apiBase);
            
            
            if (translatedData && translatedData.length > 0) {
                console.log(`检测到 ${translatedData.length} 个文字区域`);
                
                // 在Canvas上绘制翻译结果
                const translatedDataUrl = await drawTranslatedText(image, translatedData);
                
                image.translatedData = translatedData;
                image.translatedDataUrl = translatedDataUrl;
                image.status = 'completed';
                image.progress = 100;
                
                translatedImages.push(image);
            } else {
                image.status = 'completed';
                image.translatedDataUrl = image.originalDataUrl;
            }
            
        } catch (error) {
            image.status = 'error';
            image.error = error.message;
            console.error(`图片 ${image.name} 处理失败:`, error.message);
        }
        
        renderImagePreview();
    }
    
    hideLoading();
    showAlert(`翻译完成！成功处理 ${translatedImages.length} 张图片`, 'success');
    console.log('=== 翻译任务结束 ===');
}

// 调用API翻译图片
async function translateImage(image, apiKey, apiBase) {
    const modelName = document.getElementById('modelName').value;
    const modelPrompt = document.getElementById('modelPrompt').value;
    
    
    // 将图片转换为Base64
    const base64Image = image.originalDataUrl.split(',')[1];
    
    const requestData = {
        model: modelName,
        messages: [
            {
                role: 'user',
                content: [
                    { type: 'text', text: modelPrompt },
                    {
                        type: 'image_url',
                        image_url: {
                            url: `data:image/jpeg;base64,${base64Image}`
                        }
                    }
                ]
            }
        ],
        temperature: 0.3,
        max_tokens: 2048
    };
    
    
    try {
        const response = await fetch(`${apiBase}/v1/chat/completions`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData),
            timeout: 60000
        });
        
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('API错误响应:', errorText);
            throw new Error(`API请求失败: ${response.status} ${response.statusText}`);
        }
        
        const result = await response.json();
        
        const content = result.choices[0].message.content;
        console.log('模型原始输出:', content);
        
        // 解析响应内容
        const parsedData = parseResponse(content);
        
        return parsedData;
        
    } catch (error) {
        console.error('API调用异常:', error.message);
        throw new Error(`翻译失败: ${error.message}`);
    }
}

// 解析API响应
function parseResponse(content) {
    
    const results = [];
    
    // 使用正则表达式提取JSON对象
    const jsonObjectsStr = content.match(/\{[\s\S]*?\}/g) || [];
    
    for (let i = 0; i < jsonObjectsStr.length; i++) {
        const objStr = jsonObjectsStr[i];
        
        try {
            const data = JSON.parse(objStr);
            
            // 验证数据结构
            if (data.text && data.box && Array.isArray(data.box) && data.box.length === 4) {
                results.push(data);
            } else {
                console.warn(`数据格式无效，缺少必要字段或box格式错误`);
            }
        } catch (e) {
            console.warn('无法解析JSON片段:', objStr.substring(0, 50) + '...');
        }
    }
    
    console.log(`解析完成，有效结果: ${results.length}个`);
    
    return results;
}

// 在Canvas上绘制翻译文本（与Python版本对齐）
async function drawTranslatedText(image, translatedData) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = function() {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            canvas.width = img.width;
            canvas.height = img.height;
            
            // 绘制原始图片
            ctx.drawImage(img, 0, 0);
            
            // 获取配置参数
            const transparency = parseInt(document.getElementById('textBoxTransparency').value);
            const discolorationStrength = parseInt(document.getElementById('backgroundDiscolorationStrength').value);
            const margin = parseInt(document.getElementById('backgroundSampleMargin').value);
            
            // 处理每个翻译区域
            translatedData.forEach((item, index) => {
                const text = item.text;
                const box = item.box;
                
                // 转换坐标
                let x_min, y_min, x_max, y_max;
                if (box.every(coord => coord >= 0 && coord <= 1)) {
                    x_min = Math.floor(box[0] * img.width);
                    y_min = Math.floor(box[1] * img.height);
                    x_max = Math.floor(box[2] * img.width);
                    y_max = Math.floor(box[3] * img.height);
                } else {
                    x_min = Math.floor(box[0]);
                    y_min = Math.floor(box[1]);
                    x_max = Math.floor(box[2]);
                    y_max = Math.floor(box[3]);
                }
                
                // 确保坐标在图片范围内
                x_min = Math.max(0, Math.min(x_min, img.width));
                y_min = Math.max(0, Math.min(y_min, img.height));
                x_max = Math.max(0, Math.min(x_max, img.width));
                y_max = Math.max(0, Math.min(y_max, img.height));
                
                const boxWidth = x_max - x_min;
                const boxHeight = y_max - y_min;
                
                if (boxWidth <= 0 || boxHeight <= 0) {
                    console.warn(`无效的文本框尺寸，跳过此区域`);
                    return;
                }
                
                // 获取背景颜色
                const imageData = ctx.getImageData(
                    Math.max(0, x_min - margin),
                    Math.max(0, y_min - margin),
                    Math.min(img.width, boxWidth + margin * 2),
                    Math.min(img.height, boxHeight + margin * 2)
                );
                
                const backgroundColor = getDominantColor(imageData);
                const adjustedColor = addDiscoloration(backgroundColor, discolorationStrength);
                
                // 绘制半透明背景
                ctx.fillStyle = `rgba(${adjustedColor[0]}, ${adjustedColor[1]}, ${adjustedColor[2]}, ${transparency / 255})`;
                ctx.fillRect(x_min, y_min, boxWidth, boxHeight);
                
                // 计算文本颜色
                const textColor = getTextFillColor(adjustedColor);
                ctx.fillStyle = `rgb(${textColor[0]}, ${textColor[1]}, ${textColor[2]})`;
                
                // 计算字体大小
                const fontSize = calculateFontSize(text, boxWidth, boxHeight);
                ctx.font = `${fontSize}px Arial, sans-serif`;
                
                // 改进的文本绘制（与Python版本对齐）
                const lines = wrapText(ctx, text, boxWidth);
                
                // 计算行高和行间距（与Python版本更接近）
                const lineHeight = fontSize * 1.15; // 更精确的行高
                const lineSpacing = Math.max(2, Math.floor(fontSize / 8)); // 动态行间距
                const totalTextHeight = lines.length * lineHeight + (lines.length - 1) * lineSpacing;
                
                // 计算起始Y位置
                let startY = y_min + (boxHeight - totalTextHeight) / 2 + lineHeight / 2;
                
                // 逐行绘制文本，每行单独计算居中
                ctx.textAlign = 'left';
                ctx.textBaseline = 'top';
                
                lines.forEach((line, lineIndex) => {
                    // 为每行单独计算X偏移，使其居中
                    const metrics = ctx.measureText(line);
                    const lineWidth = metrics.width;
                    const xOffset = (boxWidth - lineWidth) / 2;
                    
                    const y = startY + lineIndex * (lineHeight + lineSpacing);
                    
                    // 确保不超出边界
                    if (y + lineHeight / 2 <= y_max) {
                        ctx.fillText(line, x_min + xOffset, y);
                    } else {
                        console.warn(`文本超出边界，停止绘制`);
                    }
                });
            });
            
            const resultDataUrl = canvas.toDataURL();
            resolve(resultDataUrl);
        };
        img.src = image.originalDataUrl;
    });
}

// 获取背景颜色（与Python版本对齐，从边缘采样）
function getDominantColor(imageData) {
    const data = imageData.data;
    const colorCount = {};
    
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const key = `${r},${g},${b}`;
        
        colorCount[key] = (colorCount[key] || 0) + 1;
    }
    
    let dominantColor = [128, 128, 128];
    let maxCount = 0;
    
    for (const [color, count] of Object.entries(colorCount)) {
        if (count > maxCount) {
            maxCount = count;
            dominantColor = color.split(',').map(Number);
        }
    }
    
    return dominantColor;
}

// 调整颜色（与Python版本对齐）
function addDiscoloration(color, strength) {
    const result = color.map(channel => {
        const newChannel = channel + strength;
        return newChannel > 255 ? 255 : newChannel;
    });
    
    // 如果结果是纯白色，调整为浅灰色（与Python版本一致）
    if (result[0] === 255 && result[1] === 255 && result[2] === 255) {
        return [245, 245, 245];
    }
    
    return result;
}

// 获取文本颜色（与Python版本对齐）
function getTextFillColor(backgroundColor) {
    const luminance = (
        0.299 * backgroundColor[0] +
        0.587 * backgroundColor[1] +
        0.114 * backgroundColor[2]
    ) / 255;
    
    // 与Python版本一致，返回包含alpha通道的颜色
    const textColor = luminance > 0.5 ? [0, 0, 0, 255] : [255, 255, 255, 255];
    return textColor;
}

// 计算字体大小（与Python版本对齐）
function calculateFontSize(text, width, height) {
    if (!text) {
        return 12;
    }
    
    const area = width * height;
    const charCount = text.length;
    const charArea = area * 0.8 / charCount;
    const fontSize = Math.sqrt(charArea);
    const finalFontSize = Math.max(8, Math.min(Math.floor(fontSize), 200));
    
    return finalFontSize;
}

// 文本换行（与Python版本对齐）
function wrapText(ctx, text, maxWidth) {
    const words = text.split(' ');
    const lines = [];
    let currentLine = '';
    
    // 如果没有空格，按字符处理
    if (words.length === 1) {
        return wrapTextByChar(ctx, text, maxWidth);
    }
    
    for (const word of words) {
        const testLine = currentLine + (currentLine ? ' ' : '') + word;
        const metrics = ctx.measureText(testLine);
        
        if (metrics.width <= maxWidth) {
            currentLine = testLine;
        } else {
            if (currentLine) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                // 单词太长，按字符分割
                lines.push(...wrapTextByChar(ctx, word, maxWidth));
            }
        }
    }
    
    if (currentLine) {
        lines.push(currentLine);
    }
    
    return lines;
}

// 按字符分割文本（辅助函数）
function wrapTextByChar(ctx, text, maxWidth) {
    const lines = [];
    let currentLine = '';
    
    for (const char of text) {
        const testLine = currentLine + char;
        const metrics = ctx.measureText(testLine);
        
        if (metrics.width <= maxWidth) {
            currentLine = testLine;
        } else {
            if (currentLine) {
                lines.push(currentLine);
                currentLine = char;
            }
        }
    }
    
    if (currentLine) {
        lines.push(currentLine);
    }
    
    return lines;
}

// 下载单张图片
function downloadImage(imageId) {
    const image = uploadedImages.find(img => img.id == imageId);
    if (!image || !image.translatedDataUrl) {
        showAlert('图片尚未翻译完成', 'warning');
        return;
    }
    
    const link = document.createElement('a');
    link.download = `translated-${image.name}`;
    link.href = image.translatedDataUrl;
    link.click();
}

// 下载所有图片
function downloadAllImages() {
    if (translatedImages.length === 0) {
        showAlert('没有可下载的翻译图片', 'warning');
        return;
    }
    
    translatedImages.forEach((image, index) => {
        setTimeout(() => {
            const link = document.createElement('a');
            link.download = `translated-${image.name}`;
            link.href = image.translatedDataUrl;
            link.click();
        }, index * 500); // 间隔500ms下载，避免浏览器限制
    });
    
    showAlert(`开始下载 ${translatedImages.length} 张图片`, 'success');
}

// 清空所有图片
function clearAllImages() {
    if (uploadedImages.length === 0) return;
    
    if (confirm('确定要清空所有图片吗？')) {
        uploadedImages = [];
        translatedImages = [];
        renderImagePreview();
        document.getElementById('fileInput').value = '';
        showAlert('已清空所有图片', 'success');
    }
}

// 更新下载全部按钮状态
function updateDownloadAllButton() {
    const downloadBtn = document.getElementById('downloadAllBtn');
    downloadBtn.disabled = translatedImages.length === 0;
}

// 显示提示
function showAlert(message, type) {
    const alertContainer = document.getElementById('alertContainer');
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    alert.textContent = message;
    
    alertContainer.innerHTML = '';
    alertContainer.appendChild(alert);
    alert.style.display = 'block';
    
    setTimeout(() => {
        alert.style.display = 'none';
    }, 5000);
}

// 显示加载动画
function showLoading(text, subtext = '请稍候') {
    const loadingOverlay = document.getElementById('loadingOverlay');
    const loadingText = document.getElementById('loadingText');
    const loadingSubtext = document.getElementById('loadingSubtext');
    
    loadingText.textContent = text;
    loadingSubtext.textContent = subtext;
    loadingOverlay.style.display = 'flex';
}

// 隐藏加载动画
function hideLoading() {
    const loadingOverlay = document.getElementById('loadingOverlay');
    loadingOverlay.style.display = 'none';
}