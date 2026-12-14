package org.eulerframework.uc.service;

import org.eulerframework.data.util.EntityUtils;
import org.eulerframework.resource.Tag;
import org.eulerframework.security.core.EulerUser;
import org.eulerframework.security.core.EulerUserService;
import org.eulerframework.security.core.identity.UserIdentity;
import org.eulerframework.security.core.userdetails.EulerUserDetails;
import org.eulerframework.security.exception.EulerAuthorityNotFountException;
import org.eulerframework.security.exception.EulerUserNotFountException;
import org.eulerframework.uc.dao.UserDao;
import org.eulerframework.uc.entity.AuthorityEntity;
import org.eulerframework.uc.entity.UserAuthorityEntity;
import org.eulerframework.uc.entity.UserEntity;
import org.eulerframework.uc.entity.UserTagEntity;
import org.eulerframework.uc.model.Authority;
import org.eulerframework.uc.model.User;
import org.eulerframework.uc.model.UserDto;
import org.eulerframework.uc.repository.UserAuthorityRepository;
import org.eulerframework.uc.repository.UserRepository;
import org.eulerframework.uc.repository.UserTagRepository;
import org.eulerframework.uc.service.identity.DelegatingUserIdentityService;
import org.eulerframework.uc.util.UserCenterModelUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.Assert;
import org.springframework.util.CollectionUtils;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.eulerframework.uc.entity.QUserAuthorityEntity.userAuthorityEntity;

@Service
public class UserService implements EulerUserService {
    private final Logger logger = LoggerFactory.getLogger(UserService.class);

    private UserDao userDao;
    private UserRepository userRepository;
    private UserAuthorityRepository userAuthorityRepository;
    private UserTagRepository userTagRepository;

    private DelegatingUserIdentityService delegatingUserIdentityService;

    @Override
    public User loadUserById(String userId) {
        this.logger.debug("loadUserById: {}", userId);
        UserEntity userEntity = this.userDao.queryUserEntityByUserId(userId);
        return toUser(userEntity);
    }

    @Override
    public User loadUserByUsername(String username) {
        this.logger.debug("loadUserByUsername: {}", username);
        UserEntity userEntity = this.userDao.queryUserEntityByUsername(username);
        return toUser(userEntity);
    }

    @Override
    public List<EulerUser> listUsers(int offset, int limit) {
        List<UserEntity> userEntities = this.userDao.listUserEntities(offset, limit);
        return userEntities.stream()
                .map(this::toUser)
                .collect(Collectors.toList());
    }

    public User loadUserByEmail(String email) {
        this.logger.debug("loadUserByEmail: {}", email);
        UserEntity userEntity = this.userDao.queryUserEntityByEmail(email);
        return toUser(userEntity);
    }

    public User loadUserByPhone(String phone) {
        UserEntity userEntity = this.userDao.queryUserEntityByPhone(phone);
        return toUser(userEntity);
    }

    @Override
    @Transactional
    public User createUser(EulerUserDetails userDetails) {
        Assert.isNull(userDetails.getUserId(), "userId must be null");
        User user = new User();
        user.reloadUserDetails(userDetails);
        return this.createUser(user);
    }

    @Override
    @Transactional
    public User createUser(EulerUser eulerUser) {
        User user = this.castEulerUser(eulerUser);
        user.setUserId(UUID.randomUUID().toString());
        UserEntity userEntity = UserCenterModelUtils.toUserEntity(user);
        List<UserAuthorityEntity> userAuthorityEntities = this.getUserAuthorityEntities(user);
        List<UserTagEntity> userTagEntities = this.getUserTagEntities(user);

        this.userRepository.save(userEntity);

        if (!CollectionUtils.isEmpty(userAuthorityEntities)) {
            this.userAuthorityRepository.saveAll(userAuthorityEntities);
        }

        if (!CollectionUtils.isEmpty(userTagEntities)) {
            this.userTagRepository.saveAll(userTagEntities);
        }

        return this.loadUserById(user.getUserId());
    }

    @Override
    @Transactional
    public void updateUser(EulerUser eulerUser) {
        User user = this.castEulerUser(eulerUser);
        Assert.notNull(user.getUserId(), "userId must not be null");
        UserEntity userEntity = this.userDao.queryUserEntityByUserId(user.getUserId());
        if (userEntity == null) {
            throw new EulerUserNotFountException("User not found, userId: " + user.getUserId());
        }

        // username cannot be updated
        // password cannot be updated
        EntityUtils.updateNullableField(user.getEmail(), userEntity::setEmail);
        EntityUtils.updateNullableField(user.getPhone(), userEntity::setPhone);

        userEntity.setAccountNonExpired(user.isAccountNonExpired());
        userEntity.setAccountNonLocked(user.isAccountNonLocked());
        userEntity.setCredentialsNonExpired(user.isCredentialsNonExpired());
        userEntity.setEnabled(user.isEnabled());

        if (user.getAuthorities() != null) {
            this.syncUserAuthorities(user.getUserId(), user.getAuthorities());
        }

        if (user.getTags() != null) {
            this.syncUserTags(user.getUserId(), user.getTags());
        }

        this.userRepository.save(userEntity);
    }

    /**
     * Partially updates an existing user using HTTP {@code PATCH} semantics:
     * only non-{@code null} fields in {@code patch} are applied; omitted
     * ({@code null}) fields leave the persisted state unchanged.
     *
     * @param userId the user identifier
     * @param patch  the fields to patch
     */
    @Transactional
    public void patchUser(String userId, UserDto patch) {
        Assert.hasText(userId, "userId must not be empty");
        Assert.notNull(patch, "patch must not be null");

        UserEntity userEntity = this.userDao.queryUserEntityByUserId(userId);
        if (userEntity == null) {
            throw new EulerUserNotFountException("User not found, userId: " + userId);
        }

        // username cannot be updated
        // password cannot be updated
        EntityUtils.updateNullableField(patch.getEmail(), userEntity::setEmail);
        EntityUtils.updateNullableField(patch.getPhone(), userEntity::setPhone);

        if (patch.getAccountNonExpired() != null) {
            userEntity.setAccountNonExpired(patch.getAccountNonExpired());
        }
        if (patch.getAccountNonLocked() != null) {
            userEntity.setAccountNonLocked(patch.getAccountNonLocked());
        }
        if (patch.getCredentialsNonExpired() != null) {
            userEntity.setCredentialsNonExpired(patch.getCredentialsNonExpired());
        }
        if (patch.getEnabled() != null) {
            userEntity.setEnabled(patch.getEnabled());
        }

        if (patch.getAuthorities() != null) {
            this.syncUserAuthorities(userId, patch.getAuthorities());
        }

        if (patch.getTags() != null) {
            this.syncUserTags(userId, patch.getTags());
        }

        this.userRepository.save(userEntity);
    }

    @Override
    @Transactional
    public void deleteUser(String userId) {
        List<UserIdentity> userIdentities =
                this.delegatingUserIdentityService.listUserIdentities(userId);
        if(!CollectionUtils.isEmpty(userIdentities)) {
            for (UserIdentity userIdentity : userIdentities) {
                this.delegatingUserIdentityService.deleteUserIdentity(userId, userIdentity.getIdentityId());
            }
        }

        this.userDao.deleteUserAuthorityByUserId(userId);
        this.userDao.deleteUserTagsByUserId(userId);
        this.userRepository.deleteById(userId);
    }

    @Override
    @Transactional
    public void updatePassword(String userId, String newPassword) {
        this.userDao.updatePassword(userId, newPassword);
    }

    @Autowired
    public void setUserDao(UserDao userDao) {
        this.userDao = userDao;
    }

    @Autowired
    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Autowired
    public void setUserAuthorityRepository(UserAuthorityRepository userAuthorityRepository) {
        this.userAuthorityRepository = userAuthorityRepository;
    }

    @Autowired
    public void setUserTagRepository(UserTagRepository userTagRepository) {
        this.userTagRepository = userTagRepository;
    }

    @Autowired
    public void setDelegatingUserIdentityService(DelegatingUserIdentityService delegatingUserIdentityService) {
        this.delegatingUserIdentityService = delegatingUserIdentityService;
    }

    private User castEulerUser(EulerUser eulerUser) {
        Assert.notNull(eulerUser, "eulerUser must not be null");
        Assert.isInstanceOf(User.class, eulerUser, "userDetails must be an instance of DefaultEulerUserDetails");
        return (User) eulerUser;
    }

    private User toUser(UserEntity userEntity) {
        if (userEntity == null) {
            return null;
        }
        List<AuthorityEntity> authorityEntities = this.userDao.queryUserAuthorityByUserId(userEntity.getUserId());
        List<UserTagEntity> userTagEntities = this.userDao.queryUserTagEntitiesByUserId(userEntity.getUserId());
        return UserCenterModelUtils.toUser(userEntity, authorityEntities, userTagEntities);
    }


    private void syncUserAuthorities(String userId, Collection<Authority> authorities) {
        List<UserAuthorityEntity> newUserAuthorityEntities = this.toUserAuthorityEntities(userId, authorities);
        Set<String> newAuthorities = newUserAuthorityEntities.stream().map(UserAuthorityEntity::getAuthority).collect(Collectors.toSet());

        List<UserAuthorityEntity> existsUserAuthorityEntities = this.userDao.queryUserAuthoritiesByUserId(userId);
        Set<String> existsAuthorities = existsUserAuthorityEntities.stream().map(UserAuthorityEntity::getAuthority).collect(Collectors.toSet());

        List<UserAuthorityEntity> willDelete = new ArrayList<>();
        List<UserAuthorityEntity> willAdd = new ArrayList<>();

        for (UserAuthorityEntity userAuthorityEntity : existsUserAuthorityEntities) {
            if (!newAuthorities.contains(userAuthorityEntity.getAuthority())) {
                willDelete.add(userAuthorityEntity);
            }
        }

        for (UserAuthorityEntity userAuthorityEntity : newUserAuthorityEntities) {
            if (!existsAuthorities.contains(userAuthorityEntity.getAuthority())) {
                willAdd.add(userAuthorityEntity);
            }
        }

        if (!CollectionUtils.isEmpty(willDelete)) {
            this.userAuthorityRepository.deleteAllByIdInBatch(willDelete.stream().map(UserAuthorityEntity::getId).collect(Collectors.toSet()));
        }
        if (!CollectionUtils.isEmpty(willAdd)) {
            this.userAuthorityRepository.saveAll(willAdd);
        }
    }

    private void syncUserTags(String userId, Collection<Tag> tags) {
        List<UserTagEntity> newUserTagEntities = this.toUserTagEntities(userId, tags);
        Set<String> newTagKeys = newUserTagEntities.stream().map(UserTagEntity::getTagKey).collect(Collectors.toSet());

        List<UserTagEntity> existsUserTagEntities = this.userDao.queryUserTagEntitiesByUserId(userId);
        Map<String /*tagKey*/, UserTagEntity> existsTags = existsUserTagEntities.stream()
                .collect(Collectors.toMap(UserTagEntity::getTagKey, Function.identity()));

        List<UserTagEntity> willDelete = new ArrayList<>();
        List<UserTagEntity> willAdd = new ArrayList<>();
        List<UserTagEntity> willUpdate = new ArrayList<>();

        for (UserTagEntity existsUserTagEntity : existsUserTagEntities) {
            if (!newTagKeys.contains(existsUserTagEntity.getTagKey())) {
                willDelete.add(existsUserTagEntity);
            }
        }

        for (UserTagEntity newUserTagEntity : newUserTagEntities) {
            UserTagEntity existsUserTagEntity;
            if ((existsUserTagEntity = existsTags.get(newUserTagEntity.getTagKey())) == null) {
                willAdd.add(newUserTagEntity);
            } else if (!Objects.equals(existsUserTagEntity.getTagValue(), newUserTagEntity.getTagValue())) {
                existsUserTagEntity.setTagValue(newUserTagEntity.getTagValue());
                willUpdate.add(existsUserTagEntity);
            }
        }

        if (!CollectionUtils.isEmpty(willDelete)) {
            this.userTagRepository.deleteAllByIdInBatch(willDelete.stream().map(UserTagEntity::getId).collect(Collectors.toSet()));
        }
        if (!CollectionUtils.isEmpty(willAdd)) {
            this.userTagRepository.saveAll(willAdd);
        }
        if (!CollectionUtils.isEmpty(willUpdate)) {
            this.userTagRepository.saveAll(willUpdate);
        }
    }

    private List<UserAuthorityEntity> getUserAuthorityEntities(User user) {
        return this.toUserAuthorityEntities(user.getUserId(), user.getAuthorities());
    }

    private List<UserAuthorityEntity> toUserAuthorityEntities(String userId, Collection<Authority> authorities) {
        return Optional.ofNullable(authorities).orElse(Collections.emptyList())
                .stream()
                .map(Authority::getAuthority)
                .map(authority -> {
                    AuthorityEntity authorityEntity = this.userDao.queryAuthorityEntity(authority);
                    if (authorityEntity == null) {
                        throw new EulerAuthorityNotFountException("Authority '" + authority + "' not found");
                    }
                    UserAuthorityEntity userAuthorityEntity = new UserAuthorityEntity();
                    userAuthorityEntity.setUserId(userId);
                    userAuthorityEntity.setAuthority(authority);
                    return userAuthorityEntity;
                })
                .toList();
    }

    private List<UserTagEntity> getUserTagEntities(User user) {
        return this.toUserTagEntities(user.getUserId(), user.getTags());
    }

    private List<UserTagEntity> toUserTagEntities(String userId, Collection<Tag> tags) {
        return Optional.ofNullable(tags).orElse(Collections.emptyList())
                .stream()
                .map(tag -> {
                    UserTagEntity userTagEntity = new UserTagEntity();
                    userTagEntity.setUserId(userId);
                    userTagEntity.setTagKey(tag.key());
                    userTagEntity.setTagValue(tag.value());
                    return userTagEntity;
                })
                .toList();
    }
}
