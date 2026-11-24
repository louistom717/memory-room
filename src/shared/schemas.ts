import { z } from 'zod';

const iso = z.string();

export const photoSchema = z
  .object({
    id: z.string(),
    originalName: z.string(),
    originalPath: z.string(),
    thumbPath: z.string(),
    thumbs: z.object({
      '240': z.string(),
      '640': z.string(),
      '1600': z.string(),
    }),
    takenAt: z.string(),
    takenAtSource: z.enum(['exif', 'fileTime']),
    importedAt: iso,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fileSize: z.number().int().nonnegative(),
    hash: z.string(),
    mimeType: z.string(),
    accentColor: z.string(),
    deletedAt: iso.nullable().default(null),
  })
  .passthrough();

export const photoFileSchema = z.object({
  version: z.number(),
  photos: z.array(photoSchema),
});

export const reminderSchema = z
  .object({
    enabled: z.boolean(),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    repeatYearly: z.boolean(),
  })
  .passthrough();

export const noteSchema = z
  .object({
    id: z.string(),
    text: z.string(),
    createdAt: iso,
    updatedAt: iso,
    photoIds: z.array(z.string()).default([]),
    sourceModule: z.enum(['album', 'exhibition', 'wall', 'footprint', 'home', 'drawer']),
    calendarReminder: reminderSchema.nullable().default(null),
    fontFamily: z.string().optional(),
    bold: z.boolean().optional(),
  })
  .passthrough();

export const noteFileSchema = z.object({
  version: z.number(),
  notes: z.array(noteSchema),
});

export const locationSchema = z
  .object({
    id: z.string(),
    cityName: z.string(),
    countryName: z.string(),
    cityCode: z.string(),
    lng: z.number(),
    lat: z.number(),
    visits: z.array(z.string()),
    photoIds: z.array(z.string()).default([]),
    noteIds: z.array(z.string()).default([]),
    lit: z.boolean(),
    // 单城自定义颜色：#rrggbb 或 null（跟随全局）；旧数据没有该字段也能读。
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/)
      .nullable()
      .optional(),
  })
  .passthrough();

export const locationFileSchema = z.object({
  version: z.number(),
  locations: z.array(locationSchema),
});

const albumLayoutElementSchema = z
  .object({
    id: z.string(),
    kind: z.enum(['photo', 'text']),
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
    photoId: z.string().optional(),
    text: z.string().optional(),
    role: z.enum(['title', 'body']).optional(),
    color: z.string().optional(),
    fontSize: z.number().optional(),
    fontFamily: z.string().max(64).optional(),
    bold: z.boolean().optional(),
    // 文字渐变：方向 10 选一，两个颜色由路由统一校验为 #rrggbb；旧数据缺省仍可通过。
    colorGradient: z
      .object({
        from: z.string(),
        to: z.string(),
        direction: z.enum([
          'to-left',
          'to-right',
          'to-top',
          'to-bottom',
          'from-top-left',
          'from-top-right',
          'from-bottom-right',
          'from-bottom-left',
          'from-center',
          'to-center',
        ]),
      })
      .optional(),
    fontRuns: z
      .array(
        z
          .object({
            start: z.number().int().nonnegative(),
            end: z.number().int().nonnegative(),
            fontFamily: z.string().max(64).optional(),
            bold: z.boolean().optional(),
          })
          .refine((run) => run.fontFamily !== undefined || run.bold !== undefined),
      )
      .optional(),
  })
  .passthrough();

const albumLayoutPageSchema = z
  .object({
    id: z.string(),
    elements: z.array(albumLayoutElementSchema).default([]),
  })
  .passthrough();

const albumSpineTextSchema = z
  .object({
    id: z.string(),
    slot: z.enum(['author', 'issue', 'publisher', 'custom']),
    text: z.string(),
    fontFamily: z.string().max(64).optional(),
  })
  .passthrough();

const albumPaperSchema = z
  .object({
    background: z.string(),
    ink: z.string(),
  })
  .passthrough();

export const albumSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    coverPhotoId: z.string().nullable(),
    photoIds: z.array(z.string()),
    stylePreset: z.enum(['editorial', 'gallery', 'diary', 'cinema']),
    typography: z.object({
      titleFont: z.enum(['serif', 'sans']),
      bodyPosition: z.enum(['bottom', 'side', 'top']),
      bodySize: z.enum(['sm', 'md', 'lg']),
      textDirection: z.enum(['ltr', 'rtl']).default('ltr'),
      textOrientation: z.enum(['horizontal', 'vertical']).default('horizontal'),
      textVerticalAlign: z.enum(['top', 'bottom']).default('top'),
    }),
    layout: z.array(albumLayoutPageSchema).nullable().default(null),
    pageRatio: z.enum(['portrait', 'square', 'landscape']).default('portrait'),
    coverPreset: z
      .enum(['travel', 'minimal', 'lifestyle', 'bw', 'academic', 'classic', 'fashion', 'home', 'street'])
      .default('travel'),
    coverColor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable()
      .optional(),
    coverColors: z
      .record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i))
      .nullable()
      .optional(),
    coverTextsSeeded: z.boolean().optional(),
    spineTexts: z.array(albumSpineTextSchema).optional(),
    paper: albumPaperSchema.nullable().optional(),
    createdAt: iso,
    updatedAt: iso,
    lastExportAt: z.string().nullable().default(null),
  })
  .passthrough();

export const albumFileSchema = z.object({
  version: z.number(),
  albums: z.array(albumSchema),
});

export const exhibitionItemSchema = z
  .object({
    id: z.string(),
    photoId: z.string(),
    frame: z.enum(['wood', 'black', 'none']),
    x: z.number(),
    y: z.number(),
    scale: z.number(),
    label: z.string().default(''),
    z: z.number(),
  })
  .passthrough();

export const exhibitionWallSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    items: z.array(exhibitionItemSchema).default([]),
  })
  .passthrough();

export const exhibitionSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    wallPaper: z.string(),
    updatedAt: iso,
    walls: z.array(exhibitionWallSchema).default([]),
    // 旧数据只有 items；读取后由 normalizeExhibition 迁移成一面墙
    items: z.array(exhibitionItemSchema).optional(),
  })
  .passthrough();

export const exhibitionFileSchema = z.object({
  version: z.number(),
  exhibitions: z.array(exhibitionSchema),
});

export const wallItemSchema = z.discriminatedUnion('type', [
  z
    .object({
      id: z.string(),
      type: z.literal('note'),
      noteId: z.string(),
      paperColor: z.string(),
      x: z.number(),
      y: z.number(),
      scale: z.number(),
      rotation: z.number(),
      zIndex: z.number(),
    })
    .passthrough(),
  z
    .object({
      id: z.string(),
      type: z.literal('polaroid'),
      photoId: z.string(),
      noteId: z.string().nullable(),
      caption: z.string(),
      x: z.number(),
      y: z.number(),
      scale: z.number(),
      rotation: z.number(),
      zIndex: z.number(),
      // 日期显示是后加字段，旧数据没有也能正常读取
      showDate: z.boolean().optional(),
      dateText: z.string().optional(),
      dateFont: z.string().optional(),
      dateSize: z.number().optional(),
      dateX: z.number().optional(),
      dateY: z.number().optional(),
      // 日期颜色是后加字段，缺省时沿用相纸上的默认墨色
      dateColor: z.string().optional(),
      // 日期渐变：方向必须在固定列表内，颜色在路由里再校验 #rrggbb
      dateColorGradient: z
        .object({
          from: z.string(),
          to: z.string(),
          direction: z.enum([
            'to-left',
            'to-right',
            'to-top',
            'to-bottom',
            'from-top-left',
            'from-top-right',
            'from-bottom-right',
            'from-bottom-left',
            'from-center',
            'to-center',
          ]),
        })
        .optional(),
    })
    .passthrough(),
  z
    .object({
      id: z.string(),
      type: z.literal('text'),
      text: z.string(),
      x: z.number(),
      y: z.number(),
      scale: z.number(),
      rotation: z.number(),
      zIndex: z.number(),
      width: z.number().optional(),
      height: z.number().optional(),
      fontFamily: z.string().optional(),
      fontSize: z.number(),
      color: z.string(),
      // 渐变是后加字段；方向必须在固定列表内，颜色在路由里再校验 #rrggbb
      colorGradient: z
        .object({
          from: z.string(),
          to: z.string(),
          direction: z.enum([
            'to-left',
            'to-right',
            'to-top',
            'to-bottom',
            'from-top-left',
            'from-top-right',
            'from-bottom-right',
            'from-bottom-left',
            'from-center',
            'to-center',
          ]),
        })
        .optional(),
      bold: z.boolean(),
    })
    .passthrough(),
  z
    .object({
      id: z.string(),
      type: z.literal('sticker'),
      stickerId: z.string(),
      x: z.number(),
      y: z.number(),
      scale: z.number(),
      rotation: z.number(),
      zIndex: z.number(),
    })
    .passthrough(),
  z
    .object({
      id: z.string(),
      type: z.literal('shape'),
      shape: z.enum(['rect', 'circle', 'arrow', 'line', 'brush', 'triangle', 'quad', 'trapezoid']),
      x: z.number(),
      y: z.number(),
      scale: z.number(),
      rotation: z.number(),
      zIndex: z.number(),
      // 样式字段在旧数据里不存在，读取时保持宽松
      strokeColor: z.string().optional(),
      fillColor: z.string().optional(),
      fillEnabled: z.boolean().optional(),
      lineWidth: z.number().optional(),
      lineStyle: z.enum(['solid', 'dashed']).optional(),
      points: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
      vertices: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
    })
    .passthrough(),
]);

export const wallSchema = z
  .object({
    wallId: z.string(),
    name: z.string().optional(),
    wallpaper: z.string(),
    items: z.array(wallItemSchema),
    backgroundImage: z.string().nullable().optional(),
    customPapers: z.array(z.string()).optional(),
    customWallpapers: z.array(z.string()).optional(),
  })
  .passthrough();

/** 兼容旧版单墙 { wall } 与新版多墙 { walls, currentWallId } 两种落盘格式。 */
export const wallFileSchema = z
  .object({
    version: z.number(),
    wall: wallSchema.optional(),
    walls: z.array(wallSchema).optional(),
    currentWallId: z.string().optional(),
  })
  .passthrough();

export const calendarSchema = z
  .object({
    hidden: z.array(
      z
        .object({
          photoId: z.string(),
          date: z.string(),
          hiddenAt: iso,
        })
        .passthrough(),
    ),
  })
  .passthrough();

export const calendarFileSchema = z.object({ version: z.number() }).and(calendarSchema);

/** 贴纸库：贴纸文件本身存在数据目录，这里只记录索引。 */
export const stickerSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    path: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    createdAt: iso,
    source: z.enum(['cutout', 'original']).default('cutout'),
  })
  .passthrough();

export const stickerFileSchema = z.object({
  version: z.number(),
  stickers: z.array(stickerSchema).default([]),
});

export const appSchema = z
  .object({
    schemaVersion: z.number(),
    appName: z.string(),
    createdAt: iso,
    lastOpenedAt: iso,
    ui: z
      .object({ lastPostcardShownOn: z.string().nullable() })
      .passthrough()
      .default({ lastPostcardShownOn: null }),
  })
  .passthrough();

export const SCHEMA_VERSION = 1;
