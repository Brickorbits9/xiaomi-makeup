import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  AvailabilityStatus,
  ContentReviewStatus,
  ErrorCode,
  OrderStatus,
  PaymentMockStatus,
  UserRole,
  VerificationStatus,
  type BookingDraft,
  type AuditLog,
  type Comment,
  type Message,
  type Order,
  type Post,
  type ReviewDimensions,
  type SearchFilters,
} from '@aphro/contracts'
import {
  DomainError,
  calculatePricing,
  cancelOrderWithSlot,
  confirmOrderWithSlot,
  detectTextRisk,
  isChatWritable,
  simulateDeposit,
  transitionOrder,
  validateRequirement,
} from '@aphro/validation'
import { seedData, type SeedData } from '@/data/seed'

const STORAGE_KEY = 'aphro-demo-state-v1'

interface PersistedState extends SeedData {
  activeAreaId: string
  activeRole: UserRole
  likedPostIds: string[]
  favoritePostIds: string[]
  reviewedOrderIds: string[]
}

function copySeed(): SeedData {
  return JSON.parse(JSON.stringify(seedData)) as SeedData
}

function id(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function now(): string {
  return new Date().toISOString()
}

export const useAphroStore = defineStore('aphro', () => {
  const initial = copySeed()
  const hydrated = ref(false)
  const currentUser = ref(initial.currentUser)
  const areas = ref(initial.areas)
  const artists = ref(initial.artists)
  const posts = ref(initial.posts)
  const services = ref(initial.services)
  const slots = ref(initial.slots)
  const orders = ref(initial.orders)
  const messages = ref(initial.messages)
  const reviews = ref(initial.reviews)
  const comments = ref(initial.comments)
  const verificationApplications = ref(initial.verificationApplications)
  const auditLogs = ref(initial.auditLogs)
  const activeAreaId = ref(currentUser.value.defaultAreaId)
  const activeRole = ref<UserRole>(UserRole.CONSUMER)
  const likedPostIds = ref<string[]>([])
  const favoritePostIds = ref<string[]>([])
  const reviewedOrderIds = ref<string[]>([])

  const activeArea = computed(() => areas.value.find((area) => area.id === activeAreaId.value) ?? areas.value[0])
  const effectiveUserId = computed(() => {
    if (activeRole.value === UserRole.ARTIST) return 'user-lin'
    if (activeRole.value === UserRole.ADMIN) return 'admin-demo'
    return currentUser.value.id
  })
  const managedArtistId = computed(() => 'artist-lin')
  const publicPosts = computed(() => posts.value.filter((post) => post.reviewStatus === ContentReviewStatus.APPROVED))
  const featuredArtists = computed(() => artists.value.filter((artist) => artist.featured && artist.verificationStatus === VerificationStatus.APPROVED))
  const favoritePosts = computed(() => publicPosts.value.filter((post) => favoritePostIds.value.includes(post.id)))
  const activeOrders = computed(() => orders.value.filter((order) => order.consumerId === currentUser.value.id || order.artistId === managedArtistId.value))
  const unreadCount = computed(() => messages.value.filter((message) => message.senderId !== effectiveUserId.value && message.senderId !== 'SYSTEM').length)

  function persist() {
    const payload: PersistedState = {
      currentUser: currentUser.value,
      areas: areas.value,
      artists: artists.value,
      posts: posts.value,
      services: services.value,
      slots: slots.value,
      orders: orders.value,
      messages: messages.value,
      reviews: reviews.value,
      comments: comments.value,
      verificationApplications: verificationApplications.value,
      auditLogs: auditLogs.value,
      activeAreaId: activeAreaId.value,
      activeRole: activeRole.value,
      likedPostIds: likedPostIds.value,
      favoritePostIds: favoritePostIds.value,
      reviewedOrderIds: reviewedOrderIds.value,
    }
    uni.setStorageSync(STORAGE_KEY, payload)
  }

  function hydrate() {
    if (hydrated.value) return
    try {
      const saved = uni.getStorageSync(STORAGE_KEY) as PersistedState | ''
      if (saved && Array.isArray(saved.posts) && Array.isArray(saved.orders)) {
        currentUser.value = saved.currentUser
        areas.value = saved.areas
        artists.value = saved.artists
        posts.value = saved.posts
        services.value = saved.services
        slots.value = saved.slots
        orders.value = saved.orders
        messages.value = saved.messages
        reviews.value = saved.reviews
        comments.value = saved.comments
        verificationApplications.value = saved.verificationApplications
        auditLogs.value = saved.auditLogs ?? []
        activeAreaId.value = saved.activeAreaId
        activeRole.value = saved.activeRole
        likedPostIds.value = saved.likedPostIds
        favoritePostIds.value = saved.favoritePostIds
        reviewedOrderIds.value = saved.reviewedOrderIds
      }
    } catch {
      uni.removeStorageSync(STORAGE_KEY)
    } finally {
      hydrated.value = true
    }
  }

  function resetDemo() {
    const fresh = copySeed()
    currentUser.value = fresh.currentUser
    areas.value = fresh.areas
    artists.value = fresh.artists
    posts.value = fresh.posts
    services.value = fresh.services
    slots.value = fresh.slots
    orders.value = fresh.orders
    messages.value = fresh.messages
    reviews.value = fresh.reviews
    comments.value = fresh.comments
    verificationApplications.value = fresh.verificationApplications
    auditLogs.value = fresh.auditLogs
    activeAreaId.value = fresh.currentUser.defaultAreaId
    activeRole.value = UserRole.CONSUMER
    likedPostIds.value = []
    favoritePostIds.value = []
    reviewedOrderIds.value = []
    persist()
  }

  function setActiveArea(areaId: string) {
    if (!areas.value.some((area) => area.id === areaId && area.status !== 'DISABLED')) return
    activeAreaId.value = areaId
    currentUser.value = { ...currentUser.value, defaultAreaId: areaId }
    persist()
  }

  function setActiveRole(role: UserRole) {
    activeRole.value = role
    persist()
  }

  function getArtist(artistId: string) {
    return artists.value.find((artist) => artist.id === artistId)
  }

  function getPost(postId: string) {
    return posts.value.find((post) => post.id === postId)
  }

  function getService(serviceId: string) {
    return services.value.find((service) => service.id === serviceId)
  }

  function getSlot(slotId: string) {
    return slots.value.find((slot) => slot.id === slotId)
  }

  function getOrder(orderId: string) {
    return orders.value.find((order) => order.id === orderId)
  }

  function artistPosts(artistId: string) {
    return publicPosts.value.filter((post) => post.artistId === artistId)
  }

  function artistServices(artistId: string) {
    return services.value.filter((service) => service.artistId === artistId && service.status === ContentReviewStatus.APPROVED)
  }

  function artistSlots(artistId: string) {
    return slots.value.filter((slot) => slot.artistId === artistId && slot.status === AvailabilityStatus.AVAILABLE)
  }

  function orderMessages(orderId: string) {
    return messages.value.filter((message) => message.orderId === orderId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  function toggleLike(postId: string) {
    const post = getPost(postId)
    if (!post) return
    const liked = likedPostIds.value.includes(postId)
    likedPostIds.value = liked ? likedPostIds.value.filter((value) => value !== postId) : [...likedPostIds.value, postId]
    post.metrics.likes = Math.max(0, post.metrics.likes + (liked ? -1 : 1))
    persist()
  }

  function toggleFavorite(postId: string) {
    const post = getPost(postId)
    if (!post) return
    const favorite = favoritePostIds.value.includes(postId)
    favoritePostIds.value = favorite ? favoritePostIds.value.filter((value) => value !== postId) : [...favoritePostIds.value, postId]
    post.metrics.favorites = Math.max(0, post.metrics.favorites + (favorite ? -1 : 1))
    persist()
  }

  function addComment(postId: string, content: string) {
    const value = content.trim()
    if (!value) throw new DomainError(ErrorCode.VALIDATION_ERROR, '请输入评论内容')
    const post = getPost(postId)
    if (!post) throw new DomainError(ErrorCode.NOT_FOUND, '作品不存在')
    const comment: Comment = {
      id: id('comment'), postId, userId: effectiveUserId.value, nickname: currentUser.value.nickname,
      content: value, riskFlags: detectTextRisk(value), createdAt: now(),
    }
    comments.value.push(comment)
    post.metrics.comments += 1
    persist()
    return comment
  }

  function searchArtists(filters: SearchFilters) {
    const query = filters.query.trim().toLowerCase()
    let result = artists.value.filter((artist) => artist.verificationStatus === VerificationStatus.APPROVED)
    if (filters.areaId) result = result.filter((artist) => artist.areaIds.includes(filters.areaId))
    if (query) result = result.filter((artist) => [artist.displayName, artist.bio, ...artist.skills, ...artist.sceneTags].join(' ').toLowerCase().includes(query))
    if (filters.scene) result = result.filter((artist) => artist.sceneTags.includes(filters.scene) || artistServices(artist.id).some((service) => service.scenes.includes(filters.scene)))
    if (filters.style) result = result.filter((artist) => artist.skills.includes(filters.style))
    if (filters.priceMax !== undefined) result = result.filter((artist) => artistServices(artist.id).some((service) => service.priceFrom <= Number(filters.priceMax)))
    if (filters.date) result = result.filter((artist) => artistSlots(artist.id).some((slot) => slot.date === filters.date))
    if (filters.sort === 'RATING') result = [...result].sort((a, b) => (b.stats.rating ?? 0) - (a.stats.rating ?? 0))
    if (filters.sort === 'AVAILABILITY') result = [...result].sort((a, b) => artistSlots(a.id)[0]?.date.localeCompare(artistSlots(b.id)[0]?.date ?? '') ?? 0)
    return result
  }

  function createOrder(draft: BookingDraft): Order {
    const errors = validateRequirement(draft.requirement)
    if (errors.length) throw new DomainError(ErrorCode.VALIDATION_ERROR, errors[0] ?? '预约信息不完整')
    const slot = getSlot(draft.slotId)
    const service = getService(draft.serviceId)
    if (!slot || slot.status !== AvailabilityStatus.AVAILABLE || slot.artistId !== draft.artistId) throw new DomainError(ErrorCode.SLOT_CONFLICT, '该档期刚刚不可用了')
    if (!service || service.status !== ContentReviewStatus.APPROVED || service.artistId !== draft.artistId) throw new DomainError(ErrorCode.NOT_FOUND, '服务已下架')
    const duplicate = orders.value.find((order) => order.consumerId === currentUser.value.id && order.slotId === draft.slotId && order.status === OrderStatus.PENDING)
    if (duplicate) return duplicate
    const timestamp = now()
    const order: Order = {
      id: id('order'), consumerId: currentUser.value.id, artistId: draft.artistId, serviceId: draft.serviceId, slotId: draft.slotId,
      requirement: { ...draft.requirement, referenceImages: [...draft.requirement.referenceImages] },
      pricing: calculatePricing(service.priceFrom), status: OrderStatus.PENDING, paymentMockStatus: PaymentMockStatus.NOT_STARTED,
      createdAt: timestamp, updatedAt: timestamp,
    }
    orders.value.unshift(order)
    messages.value.push({ id: id('message'), orderId: order.id, senderId: 'SYSTEM', type: 'SYSTEM', content: '预约需求已提交。订单会话已开启，请只在这里沟通本次服务。', riskFlags: [], createdAt: timestamp })
    persist()
    return order
  }

  function confirmOrder(orderId: string) {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    const slot = getSlot(order.slotId)
    if (!slot) throw new DomainError(ErrorCode.NOT_FOUND, '档期不存在')
    const result = confirmOrderWithSlot(order, slot, now())
    orders.value = orders.value.map((item) => (item.id === order.id ? result.order : item))
    slots.value = slots.value.map((item) => (item.id === slot.id ? result.slot : item))
    addSystemMessage(order.id, '妆造师已确认预约，档期已经锁定。')
    persist()
    return result.order
  }

  function cancelOrder(orderId: string, reason: string) {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    const slot = getSlot(order.slotId)
    if (!slot) {
      orders.value = orders.value.map((item) => item.id === order.id ? { ...transitionOrder(order, OrderStatus.CANCELLED, now()), cancelReason: reason } : item)
    } else {
      const result = cancelOrderWithSlot(order, slot, reason, now())
      orders.value = orders.value.map((item) => (item.id === order.id ? result.order : item))
      slots.value = slots.value.map((item) => (item.id === slot.id ? result.slot : item))
    }
    addSystemMessage(order.id, `订单已取消。原因：${reason}`)
    persist()
  }

  function payMockDeposit(orderId: string) {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    const updated = simulateDeposit(order, now())
    orders.value = orders.value.map((item) => (item.id === order.id ? updated : item))
    addSystemMessage(order.id, '测试定金状态已确认；本操作没有调用微信支付，也没有产生资金交易。')
    persist()
  }

  function startService(orderId: string) {
    updateOrderStatus(orderId, OrderStatus.IN_SERVICE, '妆造服务已开始。')
  }

  function completeService(orderId: string) {
    updateOrderStatus(orderId, OrderStatus.COMPLETED, '妆造师已发起完成，请消费者确认并评价。')
  }

  function updateOrderStatus(orderId: string, status: OrderStatus, systemMessage: string) {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    const updated = transitionOrder(order, status, now())
    orders.value = orders.value.map((item) => (item.id === order.id ? updated : item))
    addSystemMessage(order.id, systemMessage)
    persist()
  }

  function addSystemMessage(orderId: string, content: string) {
    messages.value.push({ id: id('message'), orderId, senderId: 'SYSTEM', type: 'SYSTEM', content, riskFlags: [], createdAt: now() })
  }

  function sendMessage(orderId: string, content: string, type: Message['type'] = 'TEXT') {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    if (!isChatWritable(order.status)) throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '订单已关闭，会话仅供查看')
    const participantIds = [order.consumerId, getArtist(order.artistId)?.userId]
    if (!participantIds.includes(effectiveUserId.value)) throw new DomainError(ErrorCode.PERMISSION_DENIED, '你不是该订单参与者')
    const value = content.trim()
    if (!value) throw new DomainError(ErrorCode.VALIDATION_ERROR, '消息不能为空')
    const message: Message = { id: id('message'), orderId, senderId: effectiveUserId.value, type, content: value, riskFlags: type === 'TEXT' ? detectTextRisk(value) : [], createdAt: now() }
    messages.value.push(message)
    persist()
    return message
  }

  function submitReview(orderId: string, dimensions: ReviewDimensions, content: string) {
    const order = getOrder(orderId)
    if (!order) throw new DomainError(ErrorCode.NOT_FOUND, '订单不存在')
    if (order.status !== OrderStatus.COMPLETED) throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '只有待评价订单可以评价')
    if (reviews.value.some((review) => review.orderId === order.id)) throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '该订单已评价')
    const review = { id: id('review'), orderId: order.id, consumerId: order.consumerId, artistId: order.artistId, dimensions, content: content.trim(), media: [], status: ContentReviewStatus.APPROVED, createdAt: now() }
    reviews.value.push(review)
    reviewedOrderIds.value.push(order.id)
    updateOrderStatus(order.id, OrderStatus.CLOSED, '消费者已完成评价，订单关闭。')
    const artist = getArtist(order.artistId)
    if (artist) {
      const scores = reviews.value.filter((item) => item.artistId === artist.id).flatMap((item) => Object.values(item.dimensions))
      if (scores.length) artist.stats.rating = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10
      artist.stats.reviewCount += 1
      artist.stats.completedOrders += 1
    }
    persist()
    return review
  }

  function submitVerification(payload: { serviceArea: string; bio: string; skills: string[]; rightsConfirmed: boolean }) {
    const application = verificationApplications.value.find((item) => item.userId === currentUser.value.id)
    if (!application) throw new DomainError(ErrorCode.NOT_FOUND, '认证申请不存在')
    if (!payload.rightsConfirmed || payload.skills.length === 0 || !payload.bio.trim()) throw new DomainError(ErrorCode.VALIDATION_ERROR, '请完整填写资料并确认作品授权')
    Object.assign(application, payload, { status: VerificationStatus.PENDING, updatedAt: now() })
    persist()
  }

  function reviewVerification(applicationId: string, approve: boolean, reason: string) {
    if (activeRole.value !== UserRole.ADMIN) throw new DomainError(ErrorCode.PERMISSION_DENIED, '仅管理员可执行审核')
    const application = verificationApplications.value.find((item) => item.id === applicationId)
    if (!application) throw new DomainError(ErrorCode.NOT_FOUND, '申请不存在')
    application.status = approve ? VerificationStatus.APPROVED : VerificationStatus.NEED_MORE_INFO
    application.reviewReason = reason
    application.updatedAt = now()
    addAudit('REVIEW_VERIFICATION', 'verificationApplication', application.id, reason, { status: application.status })
    persist()
  }

  function addAvailability(date: string, startAt: string, endAt: string) {
    if (activeRole.value !== UserRole.ARTIST) throw new DomainError(ErrorCode.PERMISSION_DENIED, '仅妆造师可设置档期')
    if (!date || !startAt || !endAt || startAt >= endAt) throw new DomainError(ErrorCode.VALIDATION_ERROR, '请填写有效的日期和时间')
    const duplicated = slots.value.some((slot) => slot.artistId === managedArtistId.value && slot.date === date && slot.startAt === startAt && slot.status !== AvailabilityStatus.BLOCKED)
    if (duplicated) throw new DomainError(ErrorCode.SLOT_CONFLICT, '相同起始时间的档期已存在')
    slots.value.push({ id: id('slot'), artistId: managedArtistId.value, date, startAt, endAt, status: AvailabilityStatus.AVAILABLE })
    persist()
  }

  function toggleAvailability(slotId: string) {
    if (activeRole.value !== UserRole.ARTIST) throw new DomainError(ErrorCode.PERMISSION_DENIED, '仅妆造师可管理档期')
    const slot = getSlot(slotId)
    if (!slot || slot.artistId !== managedArtistId.value) throw new DomainError(ErrorCode.NOT_FOUND, '档期不存在')
    if (slot.status === AvailabilityStatus.BOOKED) throw new DomainError(ErrorCode.SLOT_CONFLICT, '已被订单占用的档期不能直接关闭')
    slot.status = slot.status === AvailabilityStatus.AVAILABLE ? AvailabilityStatus.BLOCKED : AvailabilityStatus.AVAILABLE
    persist()
  }

  function createPostDraft(payload: { title: string; content: string; tags: string[] }) {
    if (activeRole.value !== UserRole.ARTIST) throw new DomainError(ErrorCode.ARTIST_NOT_VERIFIED, '只有认证妆造师可以发布作品')
    if (!payload.title.trim() || payload.tags.length === 0) throw new DomainError(ErrorCode.VALIDATION_ERROR, '请填写标题并选择至少一个标签')
    const post: Post = {
      id: id('post'), artistId: managedArtistId.value,
      media: [{ id: id('media'), url: '', alt: `${payload.title}演示作品`, aspectRatio: 0.9, tone: 'pearl' }],
      title: payload.title.trim(), content: payload.content.trim(), tags: [...payload.tags], scene: payload.tags[0] ?? '写真',
      areaId: activeAreaId.value, areaName: activeArea.value?.name ?? '广州大学城 · 小谷围岛',
      reviewStatus: ContentReviewStatus.DRAFT, metrics: { likes: 0, favorites: 0, comments: 0 }, createdAt: now(),
    }
    posts.value.unshift(post)
    persist()
    return post
  }

  function submitPostForReview(postId: string) {
    if (activeRole.value !== UserRole.ARTIST) throw new DomainError(ErrorCode.ARTIST_NOT_VERIFIED, '只有认证妆造师可以提交作品')
    const post = getPost(postId)
    if (!post || post.artistId !== managedArtistId.value) throw new DomainError(ErrorCode.PERMISSION_DENIED, '不能修改他人的作品')
    if (![ContentReviewStatus.DRAFT, ContentReviewStatus.REJECTED].includes(post.reviewStatus)) throw new DomainError(ErrorCode.ORDER_STATE_INVALID, '当前状态不能重复提交')
    post.reviewStatus = ContentReviewStatus.PENDING
    persist()
  }

  function reviewPost(postId: string, approve: boolean) {
    if (activeRole.value !== UserRole.ADMIN) throw new DomainError(ErrorCode.PERMISSION_DENIED, '仅管理员可审核作品')
    const post = getPost(postId)
    if (!post) throw new DomainError(ErrorCode.NOT_FOUND, '作品不存在')
    post.reviewStatus = approve ? ContentReviewStatus.APPROVED : ContentReviewStatus.REJECTED
    addAudit('REVIEW_POST', 'post', post.id, approve ? '审核通过' : '审核驳回', { reviewStatus: post.reviewStatus })
    persist()
  }

  function addAudit(action: string, targetType: string, targetId: string, reason: string, after?: unknown) {
    const log: AuditLog = { id: id('audit'), actorId: effectiveUserId.value, action, targetType, targetId, reason, createdAt: now() }
    if (after !== undefined) log.after = after
    auditLogs.value.unshift(log)
  }

  function toggleServiceVisibility(serviceId: string) {
    if (activeRole.value !== UserRole.ARTIST) throw new DomainError(ErrorCode.ARTIST_NOT_VERIFIED, '仅认证妆造师可管理服务')
    const service = getService(serviceId)
    if (!service || service.artistId !== managedArtistId.value) throw new DomainError(ErrorCode.PERMISSION_DENIED, '不能修改他人的服务')
    service.status = service.status === ContentReviewStatus.APPROVED ? ContentReviewStatus.HIDDEN : ContentReviewStatus.APPROVED
    persist()
  }

  function toggleHotArea(areaId: string) {
    if (activeRole.value !== UserRole.ADMIN) throw new DomainError(ErrorCode.PERMISSION_DENIED, '仅管理员可管理地区标签')
    const area = areas.value.find((item) => item.id === areaId)
    if (!area) throw new DomainError(ErrorCode.NOT_FOUND, '地区不存在')
    area.status = area.status === 'HOT' ? 'ENABLED' : 'HOT'
    addAudit('MANAGE_HOT_AREA', 'hotArea', area.id, `地区状态变更为 ${area.status}`, { status: area.status })
    persist()
  }

  return {
    hydrated, currentUser, areas, artists, posts, services, slots, orders, messages, reviews, comments, verificationApplications, auditLogs,
    activeAreaId, activeArea, activeRole, effectiveUserId, managedArtistId, publicPosts, featuredArtists, favoritePosts, activeOrders, unreadCount,
    likedPostIds, favoritePostIds,
    hydrate, persist, resetDemo, setActiveArea, setActiveRole, getArtist, getPost, getService, getSlot, getOrder, artistPosts, artistServices,
    artistSlots, orderMessages, toggleLike, toggleFavorite, addComment, searchArtists, createOrder, confirmOrder, cancelOrder,
    payMockDeposit, startService, completeService, sendMessage, submitReview, submitVerification, reviewVerification,
    addAvailability, toggleAvailability, createPostDraft, submitPostForReview, reviewPost, toggleServiceVisibility,
    toggleHotArea,
  }
})
