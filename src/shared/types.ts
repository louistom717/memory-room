export type TakenAtSource = 'exif' | 'fileTime';

export interface Photo {
  id: string;
  originalName: string;
  originalPath: string;
  thumbPath: string;
  thumbs: { '240': string; '640': string; '1600': string };
  takenAt: string;
  takenAtSource: TakenAtSource;
  importedAt: string;
  width: number;
  height: number;
  fileSize: number;
  hash: string;
  mimeType: string;
  accentColor: string;
  /** 原图进入数据目录的方式：link = 硬链接（共享原文件数据），copy = 复制；旧数据可能没有该字段 */
  storage?: 'link' | 'copy';
  deletedAt: string | null;
}

export interface PhotoRelinkResult {
  /** 选中文件夹里检查过的文件数 */
  scanned: number;
  /** 库里待整理的照片总数 */
  total: number;
  /** 已替换为硬链接 */
  converted: number;
  /** 文件夹里找不到内容相同的原图 */
  notFound: number;
  /** 原图与数据目录不在同一分区，跳过 */
  crossDevice: number;
  /** 哈希 / 大小校验失败或替换失败 */
  failed: number;
}

export interface CalendarReminder {
  enabled: boolean;
  month: number;
  day: number;
  repeatYearly: boolean;
}

export type SourceModule = 'album' | 'exhibition' | 'wall' | 'footprint' | 'home' | 'drawer';

export interface Note {
  id: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  photoIds: string[];
  sourceModule: SourceModule;
  calendarReminder: CalendarReminder | null;
  /** 便签字体（内置字体 id 或 serif / sans）；旧数据没有该字段时沿用默认衬线 */
  fontFamily?: string;
  /** 便签正文是否加粗 */
  bold?: boolean;
}

export interface Location {
  id: string;
  cityName: string;
  countryName: string;
  cityCode: string;
  lng: number;
  lat: number;
  visits: string[];
  photoIds: string[];
  noteIds: string[];
  lit: boolean;
  /** 单城自定义颜色（#rrggbb）：覆盖全局「已点亮」；null/缺省表示跟随全局 */
  color?: string | null;
}

export type AlbumStyle = 'editorial' | 'gallery' | 'diary' | 'cinema';
export type AlbumPageRatio = 'portrait' | 'square' | 'landscape';
export type CoverPreset = 'travel' | 'minimal' | 'lifestyle' | 'bw' | 'academic';
export type TitleFont = 'serif' | 'sans';
export type BodyPosition = 'bottom' | 'side' | 'top';
export type BodySize = 'sm' | 'md' | 'lg';

export type TextDirection = 'ltr' | 'rtl';
export type TextOrientation = 'horizontal' | 'vertical';
/** 文字在文本框内的上/下对齐；横排与竖排共用。 */
export type TextVerticalAlign = 'top' | 'bottom';

export interface AlbumTypography {
  titleFont: TitleFont;
  bodyPosition: BodyPosition;
  bodySize: BodySize;
  /** 写作方向：从左到右 / 从右到左 */
  textDirection?: TextDirection;
  /** 排列方式：横排（行）/ 竖排（列） */
  textOrientation?: TextOrientation;
  /** 文本框内的上/下对齐 */
  textVerticalAlign?: TextVerticalAlign;
}

/** 自由排版中的一个元素：照片或文字，坐标都是 0–1 的页面比例。 */
export interface AlbumLayoutElement {
  id: string;
  kind: 'photo' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  photoId?: string;
  text?: string;
  role?: 'title' | 'body';
  color?: string;
  /** 文字字号，单位是页面宽度的百分比（cqw）；缺省时按角色使用默认字号 */
  fontSize?: number;
  /** 文字字体：serif / sans 或内置字体 id；缺省时跟随影集标题字体 */
  fontFamily?: string;
  /** 整块文字加粗；缺省表示常规字重 */
  bold?: boolean;
  /** 按字符区间覆盖字体，用于同一文本块内多段不同字体；区间基于原始 text 的 UTF-16 下标 */
  fontRuns?: AlbumFontRun[];
  /** 文字渐变；缺省时按 color 纯色渲染 */
  colorGradient?: WallTextGradient;
}

/** 文本块内一段文字的字体覆盖区间：[start, end) */
export interface AlbumFontRun {
  start: number;
  end: number;
  /** 该段字体；缺省表示跟随块级字体 */
  fontFamily?: string;
  /** 该段字重覆盖；缺省表示跟随块级 bold */
  bold?: boolean;
}

/** 内页模板：整页大图 / 上图下文 / 双图并列 / 纯文字页，或自由排版。 */
export type AlbumPageTemplate = 'full' | 'stacked' | 'duo' | 'text' | 'free';

export interface AlbumLayoutPage {
  id: string;
  elements: AlbumLayoutElement[];
  /** 页面模板；缺省按自由排版处理，旧排版不会被重新摆放 */
  template?: AlbumPageTemplate;
}

export type SpineTextSlot = 'author' | 'issue' | 'publisher' | 'custom';

/**
 * 书脊上的一行可编辑版面文字。
 * 书名（刊名）不在这里：它唯一来自 album.title，书脊与封面都跟随它。
 */
export interface AlbumSpineText {
  id: string;
  slot: SpineTextSlot;
  text: string;
  fontFamily?: string;
}

/** 内页纸张配色；缺省时跟随封面预设，设置后单独覆盖。 */
export interface AlbumPaper {
  background: string;
  ink: string;
}

export interface Album {
  id: string;
  /** 影集唯一的正式命名：书名（刊名）。书脊与封面刊名都跟随它。 */
  title: string;
  coverPhotoId: string | null;
  photoIds: string[];
  stylePreset: AlbumStyle;
  typography: AlbumTypography;
  layout?: AlbumLayoutPage[] | null;
  /** 页面比例；旧数据缺省时按竖版处理 */
  pageRatio?: AlbumPageRatio;
  /** 封面版式预设；旧数据会迁移到五套新版式之一 */
  coverPreset?: CoverPreset;
  /** 封面主题色；null 或缺省表示跟随封面版式 */
  coverColor?: string | null;
  /** 多区域封面调色：键为「版式:区域」，缺省区域沿用版式颜色 */
  coverColors?: Record<string, string> | null;
  /** 封面默认文字是否已按版式铺好（只在迁移时铺一次，之后增删都由用户决定） */
  coverTextsSeeded?: boolean;
  /** 书脊上的作者 / 期数 / 出版社等可选版面文字，可增删、可留空 */
  spineTexts?: AlbumSpineText[];
  /** 内页纸张配色；null 或缺省表示跟随封面预设 */
  paper?: AlbumPaper | null;
  createdAt: string;
  updatedAt: string;
  lastExportAt: string | null;
}

export type FrameStyle = 'wood' | 'black' | 'none';

export interface ExhibitionItem {
  id: string;
  photoId: string;
  frame: FrameStyle;
  x: number;
  y: number;
  scale: number;
  label: string;
  z: number;
  /** 拖拽相框边框后自定义的宽高（墙面相对值）；缺省时按 scale 与照片比例换算 */
  w?: number;
  h?: number;
  /** 展签相对墙面的位置与字号；缺省时摆在画框正下方 */
  labelX?: number;
  labelY?: number;
  labelSize?: number;
  /** 作品说明：名称、作者、年代、介绍，用于参观时的信息面板与收藏 */
  title?: string;
  artist?: string;
  year?: string;
  description?: string;
}

export interface ExhibitionWall {
  id: string;
  name: string;
  items: ExhibitionItem[];
}

export interface Exhibition {
  id: string;
  name: string;
  wallPaper: string;
  updatedAt: string;
  walls: ExhibitionWall[];
  /** 空间形态预设；旧数据缺省时按通用标准展厅处理 */
  space?: ExhibitionSpace;
  /** 墙面 / 地面 / 天光贴图槽位（照片 id） */
  textures?: {
    wall?: string;
    floor?: string;
    sky?: string;
  };
}

export type ExhibitionSpace = 'standard' | 'preface' | 'skylight' | 'corner' | 'corridor';

export interface WallNoteItem {
  id: string;
  type: 'note';
  noteId: string;
  paperColor: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
  /** 便签纸宽高相对基准尺寸的倍数，拖动右下角改变形状 */
  width?: number;
  height?: number;
  /** 自定义便签纸图片（照片 id）；设置后用图片做纸张底纹，null 表示用纯色 */
  paperImage?: string | null;
  /** 自定义便签纸图片的透明度，0～1；纯色纸张忽略此字段 */
  paperOpacity?: number;
}

/** 拍立得相纸质感；哑光为默认，保持原有外观 */
export type WallPolaroidTexture = 'matte' | 'velvet' | 'satin' | 'art';

export interface WallPolaroidItem {
  id: string;
  type: 'polaroid';
  photoId: string;
  noteId: string | null;
  caption: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
  /** 相纸宽高相对基准尺寸的倍数；缺省时为 1，新贴的拍立得按照片比例初始化 */
  width?: number;
  height?: number;
  /** 底部文字的字体（内置字体 id 或 serif / sans）；缺省时沿用默认衬线 */
  captionFont?: string;
  /** 底部文字字号倍率；缺省 1，非法值回退 1，不设上限 */
  captionSize?: number;
  /** 是否显示底部文字；缺省视为显示，未勾选时连占位字样都不渲染 */
  showCaption?: boolean;
  /** 底部文字在相纸内的相对位置（0～100）与旋转角度 */
  captionX?: number;
  captionY?: number;
  captionRotation?: number;
  /** 是否在相纸上显示拍摄日期 */
  showDate?: boolean;
  /** 用户手填的日期（YYYY.MM.DD）；仅在没有 EXIF 拍摄日期时使用 */
  dateText?: string;
  /** 日期字体（内置字体 id 或 serif / sans）；缺省时沿用默认衬线 */
  dateFont?: string;
  /** 日期字号倍率；缺省为 1，保持原有大小，放大不设上限 */
  dateSize?: number;
  /** 日期文本在相纸内的相对位置（0～100），默认落在相纸下方空白处 */
  dateX?: number;
  dateY?: number;
  /** 日期旋转角度，和底部文字一样可以自由旋转 */
  dateRotation?: number;
  /** 照片四周留白（相对相纸基准尺寸的 px）：上、右、下、左各自独立 */
  photoPadTop?: number;
  photoPadRight?: number;
  photoPadBottom?: number;
  photoPadLeft?: number;
  /** 相纸质感；缺省为哑光，保持原有外观 */
  paperTexture?: WallPolaroidTexture;
  /** 日期文字颜色（#rrggbb）；缺省沿用相纸上的默认墨色 */
  dateColor?: string;
  /** 日期文字渐变；缺省或纯色模式时按 dateColor / 相纸默认墨色渲染 */
  dateColorGradient?: WallTextGradient;
}

/** 工具栏绘制的图形：矩形、圆形（椭圆）、箭头、直线、画笔、三角形、四边形、梯形 */
export type WallShapeKind =
  | 'rect'
  | 'circle'
  | 'arrow'
  | 'line'
  | 'brush'
  | 'triangle'
  | 'quad'
  | 'trapezoid';

/** 直线与画笔的轨迹点，相对图形包围盒的 0～100 坐标 */
export interface WallShapePoint {
  x: number;
  y: number;
}

/** 墙上的独立图形物件：与便签、拍立得、贴纸共用世界层的坐标与视图。 */
export interface WallShapeItem {
  id: string;
  type: 'shape';
  shape: WallShapeKind;
  x: number;
  y: number;
  scale: number;
  /** 可整圈旋转，落盘时归一化到 (-180, 180] */
  rotation: number;
  zIndex: number;
  /** 宽高相对基准尺寸的倍数，拖右下角改变形状 */
  width?: number;
  height?: number;
  strokeColor: string;
  fillColor: string;
  /** 矩形、圆形、三角形、四边形、梯形可单独开关填充；箭头与线条忽略此字段 */
  fillEnabled: boolean;
  /** 线宽（基准尺寸下的像素），与图形一起缩放 */
  lineWidth: number;
  /** 线型：实线或虚线，缺省为实线 */
  lineStyle?: 'solid' | 'dashed';
  /** 直线/画笔的轨迹点（0～100），其他图形不使用 */
  points?: WallShapePoint[];
  /** 三角形/四边形/梯形的顶点（相对图形框 0～100，允许拖出框外） */
  vertices?: WallShapePoint[];
}

/** 文字渐变方向：四向、四角起、中心向外与四周向中心 */
export type WallGradientDirection =
  | 'to-left'
  | 'to-right'
  | 'to-top'
  | 'to-bottom'
  | 'from-top-left'
  | 'from-top-right'
  | 'from-bottom-right'
  | 'from-bottom-left'
  | 'from-center'
  | 'to-center';

/** 文本框文字渐变：起点色、终点色与方向 */
export interface WallTextGradient {
  from: string;
  to: string;
  direction: WallGradientDirection;
}

/** 墙面上的独立文本框：能力与影集内页文字框一致（换行、字号、字体、颜色、加粗、自由改宽高）。 */
export interface WallTextItem {
  id: string;
  type: 'text';
  text: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
  /** 文本框宽高相对基准尺寸的倍数，拖右下角自由改变 */
  width?: number;
  height?: number;
  fontFamily?: string;
  fontSize: number;
  color: string;
  /** 渐变文字；缺省时按上面的纯色 color 渲染 */
  colorGradient?: WallTextGradient;
  bold: boolean;
}

export type WallItem =
  | WallNoteItem
  | WallPolaroidItem
  | WallStickerItem
  | WallShapeItem
  | WallTextItem;

/** 贴在墙上的贴纸：引用贴纸库里的一张透明 PNG。 */
export interface WallStickerItem {
  id: string;
  type: 'sticker';
  stickerId: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
  /** 宽高相对基准尺寸的倍数，拖动右下角可单独拉伸 */
  width?: number;
  height?: number;
}

/** 随心贴的贴纸：抠好的透明 PNG，文件存在数据目录里，随数据一起备份。 */
export interface Sticker {
  id: string;
  name: string;
  /** 数据目录内的相对路径，例如 stickers/ab/cd/<id>.png */
  path: string;
  width: number;
  height: number;
  createdAt: string;
  /** cutout = 抠图结果；original = 抠图失败时直接用原图做贴纸 */
  source: 'cutout' | 'original';
}

export interface Wall {
  wallId: string;
  /** 墙面名称，只在墙面选择栏展示 */
  name?: string;
  wallpaper: string;
  items: WallItem[];
  /** 自定义背景板图片（照片 id）；null 或缺省时用内置墙纸 */
  backgroundImage?: string | null;
  /** 导入过的便签纸图片库（照片 id），与内置纸色并列选择 */
  customPapers?: string[];
  /** 这面墙自己的自定义墙纸图片库（照片 id） */
  customWallpapers?: string[];
}

/** 随心贴的多面墙数据：每面墙各自保存墙纸与便签。 */
export interface WallState {
  walls: Wall[];
  currentWallId: string;
}

export interface CalendarHidden {
  photoId: string;
  date: string;
  hiddenAt: string;
}

export interface CalendarState {
  hidden: CalendarHidden[];
}

export interface AppConfig {
  schemaVersion: number;
  appName: string;
  createdAt: string;
  lastOpenedAt: string;
  ui: {
    lastPostcardShownOn: string | null;
    /** 作品展下线迁移的时间；存在即表示该数据目录已完成一次清空，不再重复迁移 */
    exhibitionsRetiredAt?: string | null;
    /** 足迹地图配色：已点亮区域、未点亮区域与行政区划边界线 */
    footprintColors?: FootprintColors | null;
    /** 界面统一字体：内置字体 id 或 serif / sans；null 表示保持默认外观 */
    appFont?: string | null;
    /** 首次打开时顶栏名字旁的提示是否已经出现过 */
    toolbarHintSeen?: boolean;
    /** 界面文字倍率；1 表示保持现有字号，可调 1.0–2.5 */
    appTextScale?: number;
    /** 界面文字颜色（#rrggbb）；null 表示保持现有墨色 */
    appTextColor?: string | null;
  };
}

/** 足迹地图的三档颜色，均为 #rrggbb；三者互不影响 */
export interface FootprintColors {
  /** 已点亮城市：区域填充与标记点 */
  lit: string;
  /** 未点亮区域：底图陆地与海面 */
  unlit: string;
  /** 行政区划边界线：点亮城市的边界描边 */
  border: string;
}

export interface DataState {
  app: AppConfig;
  photos: Photo[];
  notes: Note[];
  locations: Location[];
  albums: Album[];
  exhibitions: Exhibition[];
  wall: WallState;
  stickers: Sticker[];
  calendar: CalendarState;
}

export interface PhotoRef {
  module: 'album' | 'exhibition' | 'wall' | 'location' | 'note';
  entityId: string;
  label: string;
}

export interface PostcardData {
  date: string;
  year: number;
  photoIds: string[];
}

export interface ReminderEntry {
  noteId: string;
  noteText: string;
  month: number;
  day: number;
  nextDate: string;
  daysAhead: number;
}

export interface HomeData {
  appName: string;
  recentPhotos: Photo[];
  recentNotes: Note[];
  postcard: PostcardData | null;
  reminders: ReminderEntry[];
  footprint: { litCount: number; lastCity: string | null };
  counts: { photos: number; notes: number; albums: number; cities: number };
}

export interface ImportFailure {
  name: string;
  reason: string;
}

export interface ImportResultItem {
  name: string;
  status: 'imported' | 'duplicate' | 'failed';
  photoId?: string;
  reason?: string;
}

/** 一批导入里识别到的城市，供用户勾选后写入足迹。 */
export interface ImportCitySuggestion {
  cityCode: string;
  cityName: string;
  province?: string;
  countryName: string;
  lng: number;
  lat: number;
  /** boundary = 拍摄点落在行政边界内；radius = 按城市中心半径兜底 */
  match: 'boundary' | 'radius';
  photoIds: string[];
  photoCount: number;
  /** 这些照片的拍摄日期（YYYY-MM-DD，已去重升序） */
  visits: string[];
}

export interface ImportJobView {
  id: string;
  kind: 'import';
  status: 'running' | 'done' | 'failed';
  total: number;
  done: number;
  imported: number;
  duplicates: number;
  /** 本批成功入库的照片 id，按上传顺序；内容已存在的照片（重复）也返回其 id */
  photoIds?: string[];
  failures: ImportFailure[];
  error?: string;
  /** 有 GPS 且识别到城市的照片数 */
  locatedPhotos?: number;
  /** 没有位置信息的照片数（截图、被抹掉坐标、未开定位） */
  unlocatedPhotos?: number;
  /** 有坐标但城市库里没有对应城市的照片数 */
  unmatchedPhotos?: number;
  /** 本批识别到的城市（按照片数降序） */
  locationSuggestions?: ImportCitySuggestion[];
}
