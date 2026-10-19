import { CAMPUS_AREAS } from '@makeup-tool/validation'

// 运营方尚未确认场地、租约或开放时间；页面据此展示筹备状态。
export const campusPilot = {
  areaId: 'sysu-zhuhai',
  name: '中山大学（珠海校区）',
  openCampusNames: CAMPUS_AREAS.filter(area => area.enabled).map(area => area.name),
  shortName: '中大珠海',
  positioning: '校园内妆造预约服务一站式平台',
  studioStatus: '筹备中',
  studioPlan: '计划联系学校及相关老师，探索在中山大学科技园租用工作室，兼顾团队办公与线下妆造。租约、地址和开放时间确认后再公布。',
  venuePlan: '计划向平台用户免费提供妆造场所。场地尚未开放，当前不接受场地预约，也不代表学校已批准或合作。',
} as const
