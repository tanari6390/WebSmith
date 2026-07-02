module Api
  module V1
    class MUsersController < ApplicationController
      # GET /api/v1/m_users
      def index
        @m_users = MUser.all
        render json: { status: 'SUCCESS', data: @m_users }, status: :ok
      end

      # GET /api/v1/m_users/:id
      def show
        @m_user = MUser.find(params[:id])
        render json: { status: 'SUCCESS', data: @m_user }, status: :ok
      rescue ActiveRecord::RecordNotFound => e
        render json: { status: 'ERROR', message: e.message }, status: :not_found
      end

      # POST /api/v1/m_users
      def create
        ActiveRecord::Base.transaction do
          # 年齢 (age) カラムには NULL を、有効フラグ (is_active) には固定値 '1' を設定
          # RailsのActiveRecordではsave時にcreated_atが自動設定される
          user_params = m_user_params.merge(age: nil, is_active: '1')
          @m_user = MUser.new(user_params)
          if @m_user.save!
            render json: { status: 'SUCCESS', data: @m_user }, status: :ok
          else
            render json: { status: 'ERROR', data: @m_user.errors }, status: :unprocessable_entity
          end
        end
      rescue => e
        render json: { status: 'ERROR', message: e.message }, status: :unprocessable_entity
      end

      # PUT /api/v1/m_users/:id
      def update
        ActiveRecord::Base.transaction do
          @m_user = MUser.find(params[:id])
          if @m_user.update!(m_user_params)
            render json: { status: 'SUCCESS', data: @m_user }, status: :ok
          else
            render json: { status: 'ERROR', data: @m_user.errors }, status: :unprocessable_entity
          end
        end
      rescue ActiveRecord::RecordNotFound => e
        render json: { status: 'ERROR', message: e.message }, status: :not_found
      rescue => e
        render json: { status: 'ERROR', message: e.message }, status: :unprocessable_entity
      end

      # DELETE /api/v1/m_users/:id
      def destroy
        ActiveRecord::Base.transaction do
          @m_user = MUser.find(params[:id])
          @m_user.destroy!
          render json: { status: 'SUCCESS', data: @m_user }, status: :ok
        end
      rescue ActiveRecord::RecordNotFound => e
        render json: { status: 'ERROR', message: e.message }, status: :not_found
      rescue => e
        render json: { status: 'ERROR', message: e.message }, status: :unprocessable_entity
      end

      # GET /api/v1/m_users/check_duplicate
      def check_duplicate
        if params[:user_cd].blank?
          render json: { status: 'SUCCESS', duplicate: false }, status: :ok
          return
        end

        exists = MUser.exists?(user_cd: params[:user_cd])
        render json: { status: 'SUCCESS', duplicate: exists }, status: :ok
      end

      # GET /api/v1/m_users/roles
      def roles
        @roles = MRole.order(:role_cd).select(:role_cd, :role_name)
        render json: { status: 'SUCCESS', data: @roles }, status: :ok
      end

      private

      def m_user_params
        params.require(:m_user).permit(:user_cd, :user_name, :role_cd, :salary, :remarks)
      end
    end
  end
end
