package org.eulerframework.uc.controller.admin;

import org.eulerframework.security.core.EulerAuthority;
import org.eulerframework.security.core.userdetails.EulerUserDetails;
import org.eulerframework.security.util.UserDetailsUtils;
import org.eulerframework.uc.model.Authority;
import org.eulerframework.uc.model.User;
import org.eulerframework.uc.model.UserDto;
import org.eulerframework.uc.model.UserPasswordResetRequest;
import org.eulerframework.uc.service.UserService;
import org.eulerframework.web.core.exception.web.api.ResourceNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsPasswordService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collection;
import java.util.Collections;
import java.util.List;

/**
 * Admin-facing CRUD endpoints for users.
 */
@RestController
@RequestMapping("admin/api/users")
@PreAuthorize("hasAnyAuthority('root', 'admin')")
public class AdminUserController {
    private final UserService userService;
    private final PasswordEncoder passwordEncoder;
    private final UserDetailsPasswordService userDetailsPasswordService;

    public AdminUserController(UserService userService, PasswordEncoder passwordEncoder, UserDetailsPasswordService userDetailsPasswordService) {
        this.userService = userService;
        this.passwordEncoder = passwordEncoder;
        this.userDetailsPasswordService = userDetailsPasswordService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserDto createUser(@RequestBody UserDto request) {
        Collection<Authority> authorities = request.getAuthorities() != null
                ? request.getAuthorities()
                : Collections.emptyList();
        // 通过EulerUserDetails规范化敏感字段
        EulerUserDetails userDetails = EulerUserDetails.builder()
                .passwordEncoder(this.passwordEncoder::encode)
                .username(request.getUsername())
                .password(request.getPassword())
                .accountExpired(!Boolean.TRUE.equals(request.getAccountNonExpired()))
                .accountLocked(!Boolean.TRUE.equals(request.getAccountNonLocked()))
                .credentialsExpired(!Boolean.TRUE.equals(request.getCredentialsNonExpired()))
                .disabled(!Boolean.TRUE.equals(request.getEnabled()))
                .authorities(authorities.stream().map(EulerAuthority::getAuthority).toArray(String[]::new))
                .build();
        User userCreation = new User();
        userCreation.reloadUserDetails(userDetails);
        userCreation.setPhone(request.getPhone());
        userCreation.setEmail(request.getEmail());
        if (request.getTags() != null) {
            userCreation.setTags(request.getTags());
        }
        User createdUser = this.userService.createUser(userCreation);
        return UserDto.fromModel(createdUser);
    }

    @GetMapping
    public List<UserDto> listUsers(
            @RequestParam int offset,
            @RequestParam int limit
    ) {
        return this.userService.listUsers(offset, limit)
                .stream()
                .map(UserDto::fromModel)
                .toList();
    }

    @GetMapping("/{userId}")
    public UserDto getUser(@PathVariable String userId) {
        User user = this.userService.loadUserById(userId);
        if (user == null) {
            throw new ResourceNotFoundException("User not found");
        }
        return UserDto.fromModel(user);
    }

    @PutMapping("/{userId}")
    public UserDto updateUser(@PathVariable String userId, @RequestBody UserDto request) {
        User user = request.toModel();
        user.setUserId(userId);
        this.userService.updateUser(user);
        return UserDto.fromModel(this.userService.loadUserById(userId));
    }

    /**
     * Partially updates an existing user (HTTP {@code PATCH} semantics): only
     * fields carrying a non-{@code null} value on the request are applied;
     * omitted fields keep their persisted values.
     *
     * @param userId  the user identifier
     * @param request the fields to patch
     * @return the persisted user with credentials omitted
     */
    @PatchMapping("/{userId}")
    public UserDto patchUser(@PathVariable String userId, @RequestBody UserDto request) {
        this.userService.patchUser(userId, request);
        return UserDto.fromModel(this.userService.loadUserById(userId));
    }

    @DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteUser(@PathVariable String userId) {
        this.userService.deleteUser(userId);
    }

    /**
     * Replaces the user's password.
     */
    @PutMapping("/{userId}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetPassword(@PathVariable String userId,
                              @RequestBody UserPasswordResetRequest request) {
        User loadedUser = this.userService.loadUserById(userId);
        UserDetails userDetails = UserDetailsUtils.toEulerUserDetails(loadedUser);
        this.userDetailsPasswordService.updatePassword(userDetails,
                this.passwordEncoder.encode(request.password()));
    }
}
